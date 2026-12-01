/**
 * The open tabs and splits of each vault, kept in one file in the settings
 * folder, keyed by vault path. It was local storage, which never reached disk
 * (see PROGRESS.md). Written synchronously: the file is a few hundred bytes,
 * and a write still pending when the app quits would be lost.
 */
import fs from 'node:fs'
import path from 'node:path'

type Layouts = Record<string, unknown>

function readAll(file: string): Layouts {
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf8'))
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as Layouts) : {}
  } catch {
    return {}
  }
}

export function readLayout(file: string, vaultPath: string): unknown {
  return readAll(file)[vaultPath] ?? null
}

export function writeLayout(file: string, vaultPath: string, layout: unknown): void {
  const all = { ...readAll(file), [vaultPath]: layout }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  // Written beside it and moved into place, so a crash mid-write leaves the old file whole.
  const staged = `${file}.saving`
  fs.writeFileSync(staged, JSON.stringify(all))
  fs.renameSync(staged, file)
}
