/**
 * The vault's own trash, `.trash` at its root: deletes move there instead of
 * being unlinked, so they can be undone. Notes and whole folders both go in,
 * each named after what it was plus the moment it was deleted, with a sidecar
 * file recording where it came from so a restore puts it back there.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import type { TrashPreview } from '@shared/types'
import type { FolderContents } from '@shared/folder-contents'
import { noteStem } from '@shared/file-names'
import {
  assertInsideVault,
  assertNotBackup,
  ensureDir,
  exists,
  keepOutOfGit,
  spelledOnDisk,
  toAbsPath,
  toRelPath,
  uniquePath
} from './fs'

export interface TrashedItem {
  /** Path inside `.trash`, relative to the vault. */
  relPath: string
  /** The note's or folder's name before deletion. */
  title: string
  kind: 'note' | 'folder'
  /** How many notes it holds: 1 for a note. */
  notes: number
  /** How many other files it holds, boards, pictures and PDFs: 0 for a note. */
  files: number
  deletedAt: number
  size: number
  /** The folder it was deleted from, '' for the vault's top; null when the trash has no record (decision 511). */
  from: string | null
}

const STAMP = /^(.*) (\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})(?: \d+)?$/
const ORIGIN = '.origin'

export function trashStamp(now: Date): string {
  return now.toISOString().replace(/[:.]/g, '-').slice(0, 19)
}

/** When an entry was deleted, read from its name; a rename keeps the file's own times. */
export function deletedAtOf(name: string): number | null {
  const match = STAMP.exec(noteStem(name))
  return match ? Date.parse(`${match[2]}T${match[3]}:${match[4]}:${match[5]}Z`) : null
}

function titleOf(name: string): string {
  const bare = noteStem(name)
  return STAMP.exec(bare)?.[1] ?? bare
}

/** A name for a new entry; a second entry of the same name in the same second is numbered, never written over the first. */
export function trashEntryName(base: string, stamp: string, extension: '' | '.md', taken: (name: string) => boolean): string {
  let candidate = `${base} ${stamp}${extension}`
  for (let n = 2; taken(candidate); n++) candidate = `${base} ${stamp} ${n}${extension}`
  return candidate
}

async function moveIntoTrash(vaultPath: string, absPath: string, extension: '' | '.md', now: Date): Promise<string> {
  const trashDir = path.join(vaultPath, '.trash')
  await ensureDir(trashDir)
  await keepOutOfGit(trashDir)
  const existing = new Set(await fs.readdir(trashDir))
  const base = extension ? noteStem(path.basename(absPath)) : path.basename(absPath)
  const name = trashEntryName(base, trashStamp(now), extension, (n) => existing.has(n))
  const target = path.join(trashDir, name)
  await fs.rename(absPath, target)
  // Without the record a restore falls back to the inbox, which is not worth failing the delete over.
  await fs.writeFile(`${target}${ORIGIN}`, toRelPath(vaultPath, absPath), 'utf8').catch(() => undefined)
  return toRelPath(vaultPath, target)
}

export async function trashNote(vaultPath: string, absPath: string, now = new Date()): Promise<string> {
  assertNotBackup(absPath)
  return moveIntoTrash(vaultPath, absPath, '.md', now)
}

export async function trashFolder(vaultPath: string, relPath: string, now = new Date()): Promise<string> {
  const abs = toAbsPath(vaultPath, relPath)
  assertInsideVault(vaultPath, abs)
  assertNotBackup(abs)
  if (path.resolve(abs) === path.resolve(vaultPath)) throw new Error('The vault root cannot be deleted.')
  return moveIntoTrash(vaultPath, abs, '', now)
}

/**
 * The notes and the other files in a folder, at any depth, and the bytes of everything in it. Hidden files, a
 * `.DS_Store`, are no one's work and go uncounted. Only notes were counted, so a folder of boards, pictures or PDFs
 * read as holding nothing in the dialog that trashes it and in the trash (third audit, canvas-views 11).
 */
async function measure(dir: string): Promise<FolderContents & { size: number }> {
  let notes = 0
  let files = 0
  let size = 0
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      const inner = await measure(full)
      if (!entry.name.startsWith('.')) [notes, files] = [notes + inner.notes, files + inner.files]
      size += inner.size
    } else {
      size += (await fs.stat(full)).size
      if (entry.name.startsWith('.')) continue
      if (entry.name.toLowerCase().endsWith('.md')) notes++
      else files++
    }
  }
  return { notes, files, size }
}

/** What a folder of the vault holds, for the dialog that asks before trashing it. */
export async function folderContents(vaultPath: string, relPath: string): Promise<FolderContents> {
  const abs = toAbsPath(vaultPath, relPath)
  assertInsideVault(vaultPath, abs)
  const { notes, files } = await measure(abs)
  return { notes, files }
}

export async function listTrash(vaultPath: string): Promise<TrashedItem[]> {
  const trashDir = path.join(vaultPath, '.trash')
  if (!(await exists(trashDir))) return []
  const out: TrashedItem[] = []
  for (const entry of await fs.readdir(trashDir, { withFileTypes: true })) {
    const full = path.join(trashDir, entry.name)
    const isNote = entry.isFile() && entry.name.toLowerCase().endsWith('.md')
    if (!isNote && !entry.isDirectory()) continue
    const stat = await fs.stat(full)
    const measured = isNote ? { notes: 1, files: 0, size: stat.size } : await measure(full)
    const origin = (await fs.readFile(`${full}${ORIGIN}`, 'utf8').catch(() => '')).trim()
    out.push({
      relPath: `.trash/${entry.name}`,
      title: titleOf(entry.name),
      kind: isNote ? 'note' : 'folder',
      ...measured,
      deletedAt: deletedAtOf(entry.name) ?? stat.mtimeMs,
      from: origin ? path.posix.dirname(origin).replace(/^\.$/, '') : null
    })
  }
  return out.sort((a, b) => b.deletedAt - a.deletedAt)
}

async function uniqueFolder(parent: string, base: string): Promise<string> {
  let candidate = path.join(parent, base)
  for (let n = 2; await exists(candidate); n++) candidate = path.join(parent, `${base} ${n}`)
  return candidate
}

/** Put a trashed note or folder back where it came from, beside anything that has taken its place. */
export async function restoreFromTrash(vaultPath: string, trashRelPath: string, fallbackFolder: string): Promise<string> {
  const source = toAbsPath(vaultPath, trashRelPath)
  assertInsideVault(vaultPath, source)
  const origin = (await fs.readFile(`${source}${ORIGIN}`, 'utf8').catch(() => '')).trim()
  const isFolder = (await fs.stat(source)).isDirectory()
  const base = !origin ? titleOf(path.basename(trashRelPath)) : isFolder ? path.basename(origin) : noteStem(path.basename(origin))
  // A note goes back under the extension it had, so README.MD is not restored as README.md (decision 293).
  const extension = origin && !isFolder ? path.extname(origin) : '.md'
  const parent = origin ? path.dirname(toAbsPath(vaultPath, origin)) : toAbsPath(vaultPath, fallbackFolder)

  await ensureDir(parent)
  const target = isFolder ? await uniqueFolder(parent, base) : await uniquePath(parent, base, undefined, extension)
  assertInsideVault(vaultPath, target)
  await fs.rename(source, target)
  await fs.rm(`${source}${ORIGIN}`, { force: true })
  // By the folder's own spelling, which a rename by case alone has changed since the note left it (decision 443).
  return toRelPath(vaultPath, await spelledOnDisk(vaultPath, target))
}

/** Delete everything in the trash for good; returns how many notes and folders went. */
export async function emptyTrash(vaultPath: string): Promise<number> {
  const trashDir = path.join(vaultPath, '.trash')
  if (!(await exists(trashDir))) return 0
  let removed = 0
  for (const entry of await fs.readdir(trashDir, { withFileTypes: true })) {
    try {
      await fs.rm(path.join(trashDir, entry.name), { force: true, recursive: true })
      if (entry.isDirectory() || entry.name.toLowerCase().endsWith('.md')) removed++
    } catch {
      // Locked, or not ours to delete: leave it and empty the rest.
    }
  }
  return removed
}

const PREVIEW_CHARS = 20_000

/** The files a folder holds at any depth, hidden ones left out, as `measure` counts them. */
async function filesUnder(dir: string, prefix = ''): Promise<string[]> {
  const found: string[] = []
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    if (entry.isDirectory()) found.push(...(await filesUnder(path.join(dir, entry.name), `${prefix}${entry.name}/`)))
    else found.push(`${prefix}${entry.name}`)
  }
  return found
}

export async function previewTrashed(vaultPath: string, trashRelPath: string): Promise<TrashPreview> {
  const source = path.resolve(vaultPath, trashRelPath)
  if (!source.startsWith(path.join(vaultPath, '.trash') + path.sep)) throw new Error('Only what is in the trash can be previewed.')
  if ((await fs.stat(source)).isDirectory()) return { kind: 'folder', files: (await filesUnder(source)).sort() }
  return { kind: 'note', text: (await fs.readFile(source, 'utf8')).slice(0, PREVIEW_CHARS) }
}
