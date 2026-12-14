import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import crypto from 'node:crypto'
import { noteStem, sanitizeFilename } from '../../shared/file-names'
import { fileStamp } from '../../shared/file-stamp'
import { lineEndingOf } from '../../shared/line-endings'
import { isIgnored } from './skip-list'
import { isCaseAlias } from './case-alias'
import { decodeLegacy, isUtf8Text, notUtf8Message } from './legacy-text'

export function toRelPath(vaultPath: string, absPath: string): string {
  return path.relative(vaultPath, absPath).split(path.sep).join('/')
}

export function toAbsPath(vaultPath: string, relPath: string): string {
  return path.join(vaultPath, ...relPath.split('/'))
}

/** Reject paths that would escape the vault via `..` or an absolute segment. */
export function isInsideVault(vaultPath: string, absPath: string): boolean {
  const resolved = path.resolve(absPath)
  const root = path.resolve(vaultPath)
  return resolved === root || resolved.startsWith(root + path.sep)
}

export function assertInsideVault(vaultPath: string, absPath: string): void {
  if (!isInsideVault(vaultPath, absPath)) throw new Error(`Refusing to touch a path outside the vault: ${absPath}`)
}

/**
 * A folder a setting names, as a path in the vault, refused when it leads out of it. A vault's own settings can name
 * the inbox and the attachments folder, and `../Outside` had a task list, an import's pictures and the library's
 * copies written beside the vault (decisions 438 and 447).
 */
export function insideFolder(vaultPath: string, folder: string): string {
  const absPath = path.join(vaultPath, ...folder.split('/').filter(Boolean))
  assertInsideVault(vaultPath, absPath)
  return absPath
}

/** The write-once archive, relative to `.stone`. */
const BACKUPS_DIR = 'backups'

/** Whether a path lies inside the write-once backup archive. */
export function isBackupPath(absPath: string): boolean {
  const parts = path.resolve(absPath).split(path.sep)
  const i = parts.indexOf('.stone')
  return i !== -1 && parts[i + 1] === BACKUPS_DIR
}

/**
 * Backups exist to survive the mistake that overwrote the note, so nothing in
 * Stone — a save, a rename, a delete, a plugin — may write over one. The files
 * are chmod 0444 on disk as well; this guard is what turns that into a clear
 * refusal at the top of a write rather than an EACCES from somewhere deep
 * inside one, half-done.
 */
export function assertNotBackup(absPath: string): void {
  if (isBackupPath(absPath)) {
    throw new Error(`Backups are immutable; refusing to modify ${path.basename(absPath)}.`)
  }
}

export interface WalkedFile {
  absPath: string
  relPath: string
  mtimeMs: number
  birthtimeMs: number
  size: number
}

/** Recursively collect markdown files under `from`, the whole vault unless given, skipping ignored and placeholder entries. */
export async function walkMarkdown(vaultPath: string, from = vaultPath): Promise<WalkedFile[]> {
  const out: WalkedFile[] = []

  async function visit(dir: string): Promise<void> {
    let entries: fsSync.Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (isIgnored(entry.name)) continue
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        await visit(abs)
      } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        try {
          const st = await fs.stat(abs)
          out.push({
            absPath: abs,
            relPath: toRelPath(vaultPath, abs),
            mtimeMs: st.mtimeMs,
            birthtimeMs: st.birthtimeMs,
            size: st.size
          })
        } catch {
          // Vanished mid-walk (common in synced folders). Skip it.
        }
      }
    }
  }

  await visit(from)
  return out
}

export function hashContent(content: string): string {
  return crypto.createHash('sha1').update(content, 'utf8').digest('hex').slice(0, 16)
}

export async function readNote(absPath: string): Promise<string> {
  return fs.readFile(absPath, 'utf8')
}

/** A note's text, read as UTF-8 as the index reads it, and whether it is saved as UTF-8 (decision 481). */
export async function readNoteMarked(absPath: string): Promise<{ content: string; notUtf8: boolean }> {
  const bytes = await fs.readFile(absPath)
  return { content: bytes.toString('utf8'), notUtf8: !isUtf8Text(bytes) }
}

export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true })
}

/**
 * Makes a folder of Stone's own copies one git passes over, as pytest and mypy do with their caches: the snapshots,
 * the backups and the trash hold earlier text and deleted notes, which `git add -A` would otherwise commit
 * (decision 159). A .gitignore the folder already has is left as it is. Not worth failing a save or a delete over.
 */
export async function keepOutOfGit(dir: string): Promise<void> {
  await fs.writeFile(path.join(dir, '.gitignore'), "# Stone's own copies, kept out of version control.\n*\n", { flag: 'wx' }).catch(() => undefined)
}

/**
 * A file as it is on disk, kept beside it under a name that says so, for a change made outside Stone while one made
 * in Stone waited to be written: a code file's (decision 464) and a board's (465). Returns that name.
 */
export async function keepConflictCopy(target: string, text: string): Promise<string> {
  const { dir, name, ext } = path.parse(target)
  const copy = `${name} (conflict ${fileStamp(new Date())})${ext}`
  await fs.writeFile(path.join(dir, copy), text, 'utf8')
  return copy
}

export interface WriteResult {
  ok: boolean
  mtime: number
  /** Set when another process had changed the file since we last read it. */
  conflictBackup?: string
}

/**
 * Write a note atomically.
 *
 * Temp-file-plus-rename keeps a half-written file from ever being visible to a
 * sync client. When `expectedHash` is supplied and the file on disk no longer
 * matches, the remote version is preserved as a conflict copy before we write —
 * the same contract Obsidian Sync and Dropbox use, so nothing is lost silently.
 */
/**
 * A temporary file beside `target`, to write it whole and then move it into place. Named by the process and the
 * millisecond alone, two written at once in one folder shared it, as every note waiting to be saved is before a quit or
 * a move: one took the other's text, and the other's write failed (decision 470).
 */
export function tempBeside(target: string): string {
  return path.join(path.dirname(target), `.stone-${process.pid}-${crypto.randomUUID()}.tmp`)
}

/** The file's bytes, or null when there is no file. */
async function bytesIfThere(absPath: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(absPath)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
}

/** A note not saved as UTF-8 is not written over: its letters were lost for good at the first write (decision 481). */
function assertUtf8(absPath: string, bytes: Buffer | null): void {
  if (bytes !== null && !isUtf8Text(bytes)) throw new Error(notUtf8Message(path.basename(absPath)))
}

export async function writeNoteAtomic(
  absPath: string,
  content: string,
  expectedHash?: string
): Promise<WriteResult> {
  assertNotBackup(absPath)
  const dir = path.dirname(absPath)
  await ensureDir(dir)
  const before = await bytesIfThere(absPath)
  assertUtf8(absPath, before)

  let conflictBackup: string | undefined
  if (expectedHash && before !== null) {
    const current = before.toString('utf8')
    if (hashContent(current) !== expectedHash) {
      const stamp = fileStamp(new Date())
      const base = noteStem(path.basename(absPath))
      conflictBackup = path.join(dir, `${base} (conflict ${stamp}).md`)
      await fs.writeFile(conflictBackup, current, 'utf8')
    }
  }

  const mtime = await replaceAtomically(absPath, content)
  return { ok: true, mtime, conflictBackup }
}

/**
 * Rewrites a note not saved as UTF-8 as UTF-8, its letters read in the encoding it was saved in (decision 481).
 * Whether it was converted: a note already UTF-8 is left as it is.
 */
export async function convertNoteToUtf8(absPath: string): Promise<boolean> {
  assertNotBackup(absPath)
  const bytes = await fs.readFile(absPath)
  if (isUtf8Text(bytes)) return false
  await replaceAtomically(absPath, decodeLegacy(bytes))
  return true
}

/** Writes through a temporary file beside the note, so that a crash cannot leave half a note; its new mtime. */
async function replaceAtomically(absPath: string, content: string): Promise<number> {
  const tmp = tempBeside(absPath)
  const handle = await fs.open(tmp, 'w')
  try {
    await handle.writeFile(content, 'utf8')
    // Flush before rename so a crash cannot leave an empty file in its place.
    await handle.sync()
  } finally {
    await handle.close()
  }

  await fs.rename(tmp, absPath)
  return (await fs.stat(absPath)).mtimeMs
}

// -------------------------------------------------------------- attachments

const IMAGE_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/gif': 'gif',
  'image/webp': 'webp',
  'image/svg+xml': 'svg',
  'image/avif': 'avif',
  'image/bmp': 'bmp'
}

export function extensionForMime(mime: string): string {
  return IMAGE_EXT[mime] ?? 'bin'
}

/**
 * Write a pasted or dropped file into the vault's attachments folder.
 * Names collide constantly (`image.png` from every screenshot tool), so the
 * base name is stamped rather than deduplicated with a counter.
 */
export async function saveAttachment(
  vaultPath: string,
  folder: string,
  data: Uint8Array,
  suggestedName: string
): Promise<string> {
  const dir = path.join(vaultPath, ...folder.split('/').filter(Boolean))
  assertInsideVault(vaultPath, dir)
  assertNotBackup(dir)
  await ensureDir(dir)

  const ext = path.extname(suggestedName) || '.png'
  const base = sanitizeFilename(path.basename(suggestedName, ext)) || 'attachment'
  const stamp = fileStamp(new Date())

  let target = path.join(dir, `${base} ${stamp}${ext}`)
  let n = 2
  while (await exists(target)) {
    target = path.join(dir, `${base} ${stamp} ${n}${ext}`)
    n++
  }

  await fs.writeFile(target, data)
  // Linked by the folder's own spelling: a setting typed in another case named a folder no case-sensitive disk has,
  // and the picture broke once the note was synced to Linux, pushed to Git or published (decision 437).
  return toRelPath(vaultPath, await spelledOnDisk(vaultPath, target))
}

// ---------------------------------------------------------------- snapshots

/**
 * Keep a rolling history of each note under `.stone/snapshots`, so an
 * accidental select-all-and-type is recoverable even after autosave has run.
 * Obsidian calls this file recovery; the mechanism is the same.
 */
const MAX_SNAPSHOTS_PER_NOTE = 25

function snapshotKey(relPath: string): string {
  return crypto.createHash('sha1').update(relPath).digest('hex').slice(0, 12)
}

export async function writeSnapshot(
  vaultPath: string,
  relPath: string,
  content: string,
  stamp: number = Date.now()
): Promise<void> {
  const dir = path.join(vaultPath, '.stone', 'snapshots', snapshotKey(relPath))
  await ensureDir(dir)
  await keepOutOfGit(path.dirname(dir))

  // Skip when the newest snapshot is byte-identical, so a save that changed
  // nothing does not push a real earlier version out of the window.
  const existing = (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.md')).sort()
  const newest = existing[existing.length - 1]
  if (newest) {
    const previous = await fs.readFile(path.join(dir, newest), 'utf8').catch(() => null)
    if (previous === content) return
  }

  await fs.writeFile(path.join(dir, `${stamp}.md`), content, 'utf8')
  await fs.writeFile(path.join(dir, 'path'), relPath, 'utf8').catch(() => {})

  const all = (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.md')).sort()
  for (const stale of all.slice(0, Math.max(0, all.length - MAX_SNAPSHOTS_PER_NOTE))) {
    await fs.rm(path.join(dir, stale), { force: true }).catch(() => {})
  }
}

export async function listSnapshots(
  vaultPath: string,
  relPath: string
): Promise<{ id: string; relPath: string; savedAt: number; size: number }[]> {
  const dir = path.join(vaultPath, '.stone', 'snapshots', snapshotKey(relPath))
  let names: string[]
  try {
    names = await fs.readdir(dir)
  } catch {
    return []
  }

  const out: { id: string; relPath: string; savedAt: number; size: number }[] = []
  for (const name of names) {
    if (!name.endsWith('.md')) continue
    try {
      const st = await fs.stat(path.join(dir, name))
      out.push({
        id: name.replace(/\.md$/, ''),
        relPath,
        savedAt: Number(name.replace(/\.md$/, '')) || st.mtimeMs,
        size: st.size
      })
    } catch {
      // Ignore.
    }
  }
  return out.sort((a, b) => b.savedAt - a.savedAt)
}

export async function readSnapshot(
  vaultPath: string,
  relPath: string,
  id: string
): Promise<string | null> {
  const dir = path.join(vaultPath, '.stone', 'snapshots', snapshotKey(relPath))
  // The id is a timestamp we minted; anything else must not reach the fs.
  if (!/^\d+$/.test(id)) return null
  try {
    return await fs.readFile(path.join(dir, `${id}.md`), 'utf8')
  } catch {
    return null
  }
}

// ------------------------------------------------------------------ backups

/**
 * A write-once archive under `.stone/backups`.
 *
 * Snapshots roll: 25 per note, keyed by path, so an afternoon of saves pushes
 * out the version you actually wanted and a rename starts the history over. A
 * backup is written once under a name that is never reused, chmod'd read-only,
 * and never pruned — the copy taken today is still there a thousand edits
 * later. The cost is an archive that only grows, which is the price of a
 * version nothing can take away.
 */

function backupRoot(vaultPath: string): string {
  return path.join(vaultPath, '.stone', BACKUPS_DIR)
}

/** Backup ids are the save's timestamp, with ` -2`, `-3`… disambiguating a tie. */
const BACKUP_ID_RE = /^\d+(-\d+)?$/

function backupStamp(name: string): number {
  return Number(name.replace(/\.md$/, '').split('-')[0]) || 0
}

async function backupFiles(dir: string): Promise<string[]> {
  const names = (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.md'))
  // Numeric, not lexicographic: the ids are timestamps, and a tie-broken
  // `…-2` must sort next to the `…` it followed rather than by string order.
  return names.sort((a, b) => backupStamp(a) - backupStamp(b))
}

export async function writeBackup(
  vaultPath: string,
  relPath: string,
  content: string,
  stamp: number = Date.now()
): Promise<void> {
  const dir = path.join(backupRoot(vaultPath), snapshotKey(relPath))
  await ensureDir(dir)
  await keepOutOfGit(backupRoot(vaultPath))

  // Dedupe against the newest entry only, so a save that changed nothing adds
  // nothing while a genuine A → B → A still keeps all three versions.
  const existing = await backupFiles(dir)
  const newest = existing[existing.length - 1]
  if (newest) {
    const previous = await fs.readFile(path.join(dir, newest), 'utf8').catch(() => null)
    if (previous === content) return
  }

  // Two saves inside one millisecond must not land on the same name: the file
  // is read-only the moment it exists, so the second write would fail and the
  // version be lost rather than merely renamed.
  let target = path.join(dir, `${stamp}.md`)
  let n = 2
  while (await exists(target)) {
    target = path.join(dir, `${stamp}-${n}.md`)
    n++
  }

  await fs.writeFile(target, content, { encoding: 'utf8', mode: 0o444 })
  // `mode` is masked by the process umask at creation, so set it outright.
  await fs.chmod(target, 0o444).catch(() => {})

  // Records which note the hashed directory holds, for anyone reading the
  // archive by hand. Written once, and read-only after that like the rest.
  const marker = path.join(dir, 'path')
  if (!(await exists(marker))) {
    await fs.writeFile(marker, relPath, 'utf8').catch(() => {})
    await fs.chmod(marker, 0o444).catch(() => {})
  }
}

/**
 * Moves a note's snapshots and backups to where its new path keeps them, so a rename or a move keeps its history,
 * as VS Code's local history follows a renamed file (decision 160). They are kept under a hash of the path, and
 * were left behind. Versions a deleted note of the new name left stay beside them; a backup whose name is taken
 * is numbered, as a second save in the same millisecond is, since a backup is never lost.
 */
export async function carryHistory(vaultPath: string, moves: Map<string, string>): Promise<void> {
  for (const [from, to] of moves) {
    if (from === to) continue
    await carryInto(path.join(vaultPath, '.stone', 'snapshots'), from, to, false)
    await carryInto(backupRoot(vaultPath), from, to, true)
  }
}

async function carryInto(root: string, from: string, to: string, backups: boolean): Promise<void> {
  const source = path.join(root, snapshotKey(from))
  const target = path.join(root, snapshotKey(to))
  if (!(await exists(source))) return
  await ensureDir(target)
  for (const name of await fs.readdir(source)) {
    if (!name.endsWith('.md')) continue
    let dest = path.join(target, name)
    for (let n = 2; backups && (await exists(dest)); n++) dest = path.join(target, `${backupStamp(name)}-${n}.md`)
    if (!(await exists(dest))) await fs.rename(path.join(source, name), dest)
  }
  // The record of which note a folder holds is read-only in the backups; it is written again for the new path.
  for (const dir of [source, target]) await fs.chmod(path.join(dir, 'path'), 0o644).catch(() => {})
  await fs.rm(source, { recursive: true, force: true })
  await fs.writeFile(path.join(target, 'path'), to, 'utf8')
  if (backups) await fs.chmod(path.join(target, 'path'), 0o444).catch(() => {})
}

export async function listBackups(
  vaultPath: string,
  relPath: string
): Promise<{ id: string; relPath: string; savedAt: number; size: number }[]> {
  const dir = path.join(backupRoot(vaultPath), snapshotKey(relPath))
  const out: { id: string; relPath: string; savedAt: number; size: number }[] = []
  for (const name of await backupFiles(dir)) {
    try {
      const st = await fs.stat(path.join(dir, name))
      out.push({
        id: name.replace(/\.md$/, ''),
        relPath,
        savedAt: backupStamp(name) || st.mtimeMs,
        size: st.size
      })
    } catch {
      // Vanished between readdir and stat.
    }
  }
  return out.sort((a, b) => b.savedAt - a.savedAt)
}

export async function readBackup(
  vaultPath: string,
  relPath: string,
  id: string
): Promise<string | null> {
  // The id is a name we minted; anything else must not reach the fs.
  if (!BACKUP_ID_RE.test(id)) return null
  const dir = path.join(backupRoot(vaultPath), snapshotKey(relPath))
  try {
    return await fs.readFile(path.join(dir, `${id}.md`), 'utf8')
  } catch {
    return null
  }
}

// ------------------------------------------------------------ folder shuffle

export async function listFolders(vaultPath: string): Promise<string[]> {
  const out: string[] = []
  async function visit(dir: string): Promise<void> {
    let entries: fsSync.Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || isIgnored(entry.name)) continue
      const abs = path.join(dir, entry.name)
      out.push(toRelPath(vaultPath, abs))
      await visit(abs)
    }
  }
  await visit(vaultPath)
  return out.sort()
}

/** Move a file or folder inside the vault, refusing to nest a folder in itself. */
export async function movePath(
  vaultPath: string,
  fromRel: string,
  toRel: string
): Promise<string> {
  const from = toAbsPath(vaultPath, fromRel)
  const to = toAbsPath(vaultPath, toRel)
  assertInsideVault(vaultPath, from)
  assertInsideVault(vaultPath, to)
  assertNotBackup(from)
  assertNotBackup(to)

  const resolvedFrom = path.resolve(from)
  const resolvedTo = path.resolve(to)
  if (resolvedTo === resolvedFrom || resolvedTo.startsWith(resolvedFrom + path.sep)) {
    throw new Error('A folder cannot be moved inside itself.')
  }

  await ensureDir(path.dirname(to))
  // Not a plain `exists` check: a case-only rename finds itself. See isSameEntry.
  if ((await exists(to)) && !(await isSameEntry(from, to))) {
    // Named as the disk spells the one there, not as the moved file is spelt: `Ideas.md` beside `ideas.md` (decision
    // 590).
    throw new Error(`"${path.basename(await spelledOnDisk(vaultPath, to))}" already exists there.`)
  }
  await fs.rename(from, to)
  return toRelPath(vaultPath, await spelledOnDisk(vaultPath, to))
}

/**
 * A path inside the vault as the disk spells it. A disk that ignores case reads a note by any case of its path, and a
 * folder typed in another case is the same folder there (decisions 434, 435).
 */
export async function spelledOnDisk(vaultPath: string, absPath: string): Promise<string> {
  const onDisk = toRelPath(await fs.realpath(vaultPath), await fs.realpath(absPath))
  return isCaseAlias(toRelPath(vaultPath, absPath), onDisk) ? toAbsPath(vaultPath, onDisk) : absPath
}

export async function readBinary(absPath: string): Promise<Buffer> {
  return fs.readFile(absPath)
}

export async function exists(p: string): Promise<boolean> {
  try {
    await fs.access(p)
    return true
  } catch {
    return false
  }
}

/**
 * Whether two paths are the same entry on disk.
 *
 * macOS formats APFS case-insensitively by default, so `exists()` answers true
 * for `Notes` while only `notes` is on disk. Every "is the target taken?" check
 * therefore reports a collision with the very file being renamed the moment the
 * rename is a change of case — which is exactly when someone is fixing
 * capitalisation. Inode and device identify the entry itself and settle it.
 */
export async function isSameEntry(a: string, b: string): Promise<boolean> {
  try {
    const [statA, statB] = await Promise.all([fs.stat(a), fs.stat(b)])
    return statA.ino === statB.ino && statA.dev === statB.dev
  } catch {
    return false
  }
}

/** Append a line to a note, creating it (with an optional header) if absent. */
export async function appendLine(
  absPath: string,
  line: string,
  createWith?: string
): Promise<void> {
  assertNotBackup(absPath)
  await ensureDir(path.dirname(absPath))
  if (!(await exists(absPath))) {
    await fs.writeFile(absPath, `${createWith ?? ''}${line}\n`, 'utf8')
    return
  }
  const bytes = await fs.readFile(absPath)
  assertUtf8(absPath, bytes)
  const current = bytes.toString('utf8')
  // The note's own line ending, so a Windows note does not get one line ending in a plain one (decision 273).
  const ending = lineEndingOf(current)
  const sep = current.endsWith('\n') || current.length === 0 ? '' : ending
  await fs.appendFile(absPath, `${sep}${line}${ending}`, 'utf8')
}

export { sanitizeFilename }

/**
 * Append ` 2`, ` 3`, … until the path is free.
 *
 * `ignore` is the file being renamed, when there is one: a case-only rename
 * collides with itself on a case-insensitive filesystem, and treating that as
 * taken turns "Foo" → "foo" into "foo 2".
 */
export async function uniquePath(dir: string, base: string, ignore?: string, extension = '.md'): Promise<string> {
  const free = async (candidate: string): Promise<boolean> => {
    if (!(await exists(candidate))) return true
    return ignore ? isSameEntry(candidate, ignore) : false
  }

  let candidate = path.join(dir, `${base}${extension}`)
  let n = 2
  while (!(await free(candidate))) {
    candidate = path.join(dir, `${base} ${n}${extension}`)
    n++
  }
  return candidate
}
