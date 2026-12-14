import fs from 'node:fs/promises'
import path from 'node:path'
import { isPassedOver } from './import-paths'

/**
 * The files under `dir` whose names `match` takes, in every folder but another app's own (decision 342), each by the
 * path it has under `dir`. A symbolic link is followed, to a folder or a file, as Obsidian reads one: it was passed
 * over without a word, being neither a folder nor a file itself, so the notes it led to stayed behind and the links
 * to them led nowhere (third audit, import 18). A folder is read once, so a link back up to it ends there.
 */
export async function walk(dir: string, match: (name: string) => boolean): Promise<string[]> {
  const out: string[] = []
  const read = new Set<string>()
  async function visit(current: string): Promise<void> {
    const entries = await fs.readdir(current, { withFileTypes: true }).catch(() => [])
    const real = await fs.realpath(current).catch(() => current)
    if (read.has(real)) return
    read.add(real)
    for (const entry of entries) {
      // A hidden folder is the old app's own, `.obsidian` or `.trash`, whose deleted notes came back (decision 342).
      if (isPassedOver(entry.name)) continue
      const abs = path.join(current, entry.name)
      // A link that leads nowhere is neither.
      const kind = entry.isSymbolicLink() ? await fs.stat(abs).catch(() => null) : entry
      if (kind?.isDirectory()) await visit(abs)
      else if (kind?.isFile() && match(entry.name)) out.push(abs)
    }
  }
  await visit(dir)
  return out
}
