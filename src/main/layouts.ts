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

/**
 * Each window's latest layout, written again as the window closes. Windows on one vault share its record, and the one
 * closed last has the last word: a window wrote its layout only as it changed, so a second window on the vault wrote
 * over the first's while the first stayed open, and its tabs were what came back (decision 624).
 */
export function createLayoutKeeper(file: () => string) {
  const latest = new Map<number, { vaultPath: string; layout: unknown }>()
  return {
    write(windowId: number, vaultPath: string, layout: unknown): void {
      latest.set(windowId, { vaultPath, layout })
      writeLayout(file(), vaultPath, layout)
    },
    /** A window closing on `vaultPath`; one that has left the vault it last saved for since writes nothing. */
    closed(windowId: number, vaultPath: string | null): void {
      const last = latest.get(windowId)
      latest.delete(windowId)
      if (last && last.vaultPath === vaultPath) writeLayout(file(), last.vaultPath, last.layout)
    }
  }
}
