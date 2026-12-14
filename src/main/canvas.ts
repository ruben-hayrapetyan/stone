import fs from 'node:fs/promises'
import path from 'node:path'
import type { CanvasData, CanvasFile } from '@shared/types'
import { withoutByteOrderMark } from '@shared/line-endings'
import { canvasText, sameBoard } from '@shared/canvas-text'
import { isCardFile } from '@shared/card-files'
import {
  assertInsideVault,
  ensureDir,
  exists,
  isInsideVault,
  keepConflictCopy,
  tempBeside,
  toAbsPath
} from './vault/fs'

/**
 * Canvas files.
 *
 * A `.canvas` is JSON, not markdown, so it sits outside the note index rather
 * than being bolted into it — the indexer's whole job is parsing markdown, and
 * teaching it about a second format to gain a filename in a list would be a bad
 * trade. These are read and written directly instead.
 *
 * The writes are atomic in the same way note writes are: a canvas lives in a
 * synced folder like everything else, and a half-written JSON file is worse
 * than a half-written note because it will not parse at all.
 */

const EMPTY: CanvasData = { nodes: [], edges: [] }

/** Every file in the vault's folders, as absolute paths with their names. */
async function vaultFiles(vaultPath: string): Promise<{ abs: string; name: string }[]> {
  const out: { abs: string; name: string }[] = []

  const walk = async (dir: string): Promise<void> => {
    let entries: import('node:fs').Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        // The same exclusions the note walk uses: Stone's own state, the trash,
        // and anything a sync client keeps to itself.
        if (entry.name.startsWith('.')) continue
        await walk(abs)
        continue
      }
      out.push({ abs, name: entry.name })
    }
  }

  await walk(vaultPath)
  return out
}

const relativeTo = (vaultPath: string, abs: string): string => path.relative(vaultPath, abs).split(path.sep).join('/')

/** Every canvas in the vault, newest first. */
export async function listCanvases(vaultPath: string): Promise<CanvasFile[]> {
  const out: CanvasFile[] = []
  for (const { abs, name } of await vaultFiles(vaultPath)) {
    if (!name.toLowerCase().endsWith('.canvas')) continue
    const stat = await fs.stat(abs).catch(() => null)
    if (!stat) continue
    out.push({ relPath: relativeTo(vaultPath, abs), name: name.replace(/\.canvas$/i, ''), mtime: stat.mtimeMs })
  }
  return out.sort((a, b) => b.mtime - a.mtime)
}

/** The pictures, PDFs and boards a board's toolbar offers as cards besides notes, by path (decision 610). */
export async function listCardFiles(vaultPath: string): Promise<string[]> {
  const files = await vaultFiles(vaultPath)
  return files
    .filter(({ name }) => isCardFile(name))
    .map(({ abs }) => relativeTo(vaultPath, abs))
    .sort()
}

/**
 * Read a canvas, tolerating a file that is not one.
 *
 * A malformed canvas returns empty rather than throwing, because the alternative
 * is a screen that cannot open at all — and the file is still on disk, unharmed,
 * for the user to look at.
 */
export async function readCanvas(vaultPath: string, relPath: string): Promise<CanvasData> {
  const abs = toAbsPath(vaultPath, relPath)
  assertInsideVault(vaultPath, abs)
  return boardIn(await fs.readFile(abs, 'utf8').catch(() => ''))
}

/**
 * The files a board's cards name that are not in the vault, for their cards to say so where they looked like cards
 * for files there (decision 585). A folder, or a path out of the vault, can't be shown on a card either.
 */
export async function missingFiles(vaultPath: string, files: string[]): Promise<string[]> {
  const gone = await Promise.all(
    files.map(async (file) => {
      const abs = toAbsPath(vaultPath, file)
      if (!isInsideVault(vaultPath, abs)) return true
      const stat = await fs.stat(abs).catch(() => null)
      return !stat?.isFile()
    })
  )
  return files.filter((_, at) => gone[at])
}

/** The cards and arrows a canvas file's text holds, or none for text that is not a board. */
function boardIn(text: string): CanvasData {
  try {
    const parsed = JSON.parse(withoutByteOrderMark(text)) as Partial<CanvasData>
    return {
      nodes: Array.isArray(parsed.nodes) ? parsed.nodes : [],
      edges: Array.isArray(parsed.edges) ? parsed.edges : []
    }
  } catch {
    return { ...EMPTY }
  }
}

/** Whether a canvas file's text is a JSON object, the shape `readCanvas` reads. */
function holdsBoard(text: string): boolean {
  try {
    const parsed: unknown = JSON.parse(withoutByteOrderMark(text))
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
  } catch {
    return false
  }
}

/**
 * `base` is the board the change was made on: a file that no longer holds it was changed outside Stone meanwhile, by a
 * sync or another app, and that change is kept in a conflict copy beside it, as a note's is, where the write went over
 * it with nothing said (decision 465).
 */
export async function writeCanvas(
  vaultPath: string,
  relPath: string,
  data: CanvasData,
  base?: CanvasData
): Promise<{ conflictCopy?: string }> {
  const abs = toAbsPath(vaultPath, relPath)
  assertInsideVault(vaultPath, abs)
  const missing = (error: NodeJS.ErrnoException): string | null => (error.code === 'ENOENT' ? null : '')
  const current = await fs.readFile(abs, 'utf8').catch(missing)
  // A board deleted or moved outside Stone while it was open was made again by the next change made to it, undoing the
  // deletion; a note deleted while open is held back the same way (decision 455).
  if (current === null) {
    throw new Error(`"${path.basename(relPath)}" is no longer on disk, so this change was not saved.`)
  }
  // A canvas that cannot be read opens empty, and the first card added was written in place of all it held. It is
  // left as it is until it is fixed, as an unreadable settings.json is (decision 269).
  if (current.trim() && !holdsBoard(current)) {
    throw new Error(`"${path.basename(relPath)}" could not be read, so Stone won't change it until it is fixed.`)
  }
  const conflictCopy = base && !sameBoard(boardIn(current), base) ? await keepConflictCopy(abs, current) : null
  await writeBoardFile(abs, canvasText(current, data))
  return conflictCopy ? { conflictCopy } : {}
}

/** Through a temporary file beside it, so a board is never left half written. */
async function writeBoardFile(abs: string, text: string): Promise<void> {
  await ensureDir(path.dirname(abs))
  const tmp = tempBeside(abs)
  const handle = await fs.open(tmp, 'w')
  try {
    await handle.writeFile(text, 'utf8')
    await handle.sync()
  } finally {
    await handle.close()
  }
  await fs.rename(tmp, abs)
}

export async function createCanvas(
  vaultPath: string,
  folder: string,
  name: string
): Promise<{ relPath: string }> {
  const clean = name.replace(/[\\/:*?"<>|#^[\]]/g, '').trim() || 'Canvas'
  const dir = folder ? path.join(vaultPath, folder) : vaultPath
  assertInsideVault(vaultPath, dir)
  await ensureDir(dir)

  let candidate = path.join(dir, `${clean}.canvas`)
  let n = 2
  while (await exists(candidate)) {
    candidate = path.join(dir, `${clean} ${n}.canvas`)
    n++
  }

  await writeBoardFile(candidate, canvasText('', EMPTY))
  return { relPath: path.relative(vaultPath, candidate).split(path.sep).join('/') }
}
