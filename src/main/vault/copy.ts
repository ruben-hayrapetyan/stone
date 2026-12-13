/**
 * A copy of the vault for Export the whole vault (decision 213): every file, the pictures, canvases and
 * documents the notes show as well as the notes. Only the notes were copied, so an exported note's picture was
 * missing. Stone's own folder, version control, the trash and sync bookkeeping stay behind, as the note walk
 * passes over them.
 */
import type { Dirent } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { isIgnored } from './skip-list'

async function filesUnder(dir: string, out: string[]): Promise<void> {
  let entries: Dirent[]
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (isIgnored(entry.name)) continue
    const abs = path.join(dir, entry.name)
    if (entry.isDirectory()) await filesUnder(abs, out)
    else if (entry.isFile()) out.push(abs)
  }
}

export async function copyVault(
  vaultPath: string,
  folder: string
): Promise<{ notes: number; files: number; failed: string[] }> {
  // Listed before anything is copied, so an export into a folder inside the vault is not copied into itself.
  const found: string[] = []
  await filesUnder(vaultPath, found)

  let notes = 0
  let files = 0
  const failed: string[] = []
  for (const abs of found) {
    const relPath = path.relative(vaultPath, abs)
    const target = path.join(folder, relPath)
    try {
      await fs.mkdir(path.dirname(target), { recursive: true })
      await fs.copyFile(abs, target)
      if (abs.toLowerCase().endsWith('.md')) notes++
      else files++
    } catch {
      // One file that cannot be copied should not abandon the rest of the export, but it is named after: the
      // message counted only what was copied, so an export kept as a backup lacked it with nothing said (477).
      failed.push(relPath.split(path.sep).join('/'))
    }
  }
  return { notes, files, failed }
}
