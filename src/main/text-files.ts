import fs from 'node:fs/promises'
import path from 'node:path'
import { isTextFile, skipFolder } from '@shared/text-files'
import { toRelPath } from './vault/fs'
import { isIgnored } from './vault/skip-list'
import { withLf, writtenLike } from '@shared/line-endings'
import { fileStamp } from '@shared/file-stamp'

/**
 * Code, data and plain-text files in the vault, for Go to file and a plain
 * editor. The renderer names a file by its absolute path, so every read and
 * write is checked here: inside the vault, or one of the settings files Stone
 * itself offers to open, and a text file at that.
 */

/** Enough for any vault of notes; a folder with more is a project, not a vault. */
const MAX_FILES = 5000

export async function listTextFiles(vaultPath: string, limit = MAX_FILES): Promise<string[]> {
  const found: string[] = []
  async function visit(dir: string): Promise<void> {
    const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
    for (const entry of entries) {
      if (found.length >= limit) return
      if (isIgnored(entry.name)) continue
      const abs = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        if (!skipFolder(entry.name)) await visit(abs)
      } else if (entry.isFile() && isTextFile(entry.name)) found.push(toRelPath(vaultPath, abs))
    }
  }
  await visit(vaultPath)
  return found.sort((a, b) => a.localeCompare(b))
}

/** Where a path really leads, following links; a file not made yet is placed by its folder. */
async function realPath(file: string): Promise<string> {
  try {
    return await fs.realpath(file)
  } catch {
    return path.join(await fs.realpath(path.dirname(file)), path.basename(file))
  }
}

async function checked(file: string, vaultPath: string | null, allowed: string[]): Promise<string> {
  const real = await realPath(path.resolve(file))
  const listed = await Promise.all(allowed.map((p) => realPath(p).catch(() => p)))
  const vault = vaultPath ? await fs.realpath(vaultPath).catch(() => null) : null
  const inVault = vault !== null && !path.relative(vault, real).startsWith('..') && !path.isAbsolute(path.relative(vault, real))
  if (!inVault && !listed.includes(real)) throw new Error(`${path.basename(file)} is outside the vault, so Stone will not open it here.`)
  if (!isTextFile(real)) throw new Error(`${path.basename(file)} is not a text file Stone edits here.`)
  return real
}

export async function readTextFile(file: string, vaultPath: string | null, allowed: string[]): Promise<string> {
  return withLf(await fs.readFile(await checked(file, vaultPath, allowed), 'utf8'))
}

/**
 * Writes with the line ending the file already has, since the editor holds plain line breaks (decision 147). `base` is
 * the text the typing was made on: a file that no longer holds it was changed outside Stone meanwhile, by a formatter,
 * a sync or `git`, and that change is kept in a conflict copy beside it, as a note's is, where the write went over it
 * with nothing said (decision 464).
 */
export async function writeTextFile(
  file: string,
  text: string,
  vaultPath: string | null,
  allowed: string[],
  base?: string
): Promise<{ conflictCopy?: string }> {
  const target = await checked(file, vaultPath, allowed)
  const missing = (error: NodeJS.ErrnoException): string | null => (error.code === 'ENOENT' ? null : '')
  const before = await fs.readFile(target, 'utf8').catch(missing)
  // A file deleted outside Stone while it was open was made again by the next keystroke, undoing the deletion; a note
  // and a canvas are held back the same way (decision 458). Each file Stone edits here is one it has opened.
  if (before === null) throw new Error(`"${path.basename(file)}" is no longer on disk, so this change was not saved.`)
  const conflictCopy = base !== undefined && withLf(before) !== base ? await keepConflictCopy(target, before) : null
  await fs.writeFile(target, writtenLike(text, before), 'utf8')
  return conflictCopy ? { conflictCopy } : {}
}

/** The file as it is on disk, kept beside it under a name that says so; returns that name. */
async function keepConflictCopy(target: string, text: string): Promise<string> {
  const { dir, name, ext } = path.parse(target)
  const copy = `${name} (conflict ${fileStamp(new Date())})${ext}`
  await fs.writeFile(path.join(dir, copy), text, 'utf8')
  return copy
}
