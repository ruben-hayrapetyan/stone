/**
 * Every name a note answers to in a `[[link]]`, in one table, so main's index
 * and the editor's problem marks resolve a link the same way.
 */

export interface Nameable {
  relPath: string
  title: string
  aliases: string[]
}

/**
 * Aliases and titles are claimed first, then file names, each by the first
 * note to ask; full paths go last and win outright, so `[[Projects/Review]]`
 * is never captured by an unrelated note that happens to be called "Review".
 * The notes ask in the order of their paths, not the order they were found or
 * made, so a shared name reaches the same note after a restart, and the
 * original keeps it from "Weekly copy" or "Site (3)" (decision 214).
 */
export function buildLinkIndex(notes: Iterable<Nameable>): Map<string, string> {
  const index = new Map<string, string>()
  const claim = (name: string, relPath: string, overwrite = false): void => {
    const key = nameKey(name)
    if (!key) return
    if (overwrite || !index.has(key)) index.set(key, relPath)
  }
  const all = [...notes].sort((a, b) => order(stemOf(a.relPath), stemOf(b.relPath)) || order(a.relPath, b.relPath))
  for (const note of all) {
    for (const alias of note.aliases) claim(alias, note.relPath)
    claim(note.title, note.relPath)
  }
  for (const note of all) claim(baseName(note.relPath), note.relPath)
  for (const note of all) claim(stemOf(note.relPath), note.relPath, true)
  return index
}

/**
 * A name as the index compares it: trimmed, in one case, and in one Unicode form. "é" may be one character or an "e"
 * and a combining accent; a Mac types the first, and older Mac disks and some sync tools write file names in the
 * second, so `[[café]]` found no note named so (decision 282).
 */
export function nameKey(name: string): string {
  return name.trim().normalize('NFC').toLowerCase()
}

/** By code unit, which main and the renderer agree on whatever their locale. */
function order(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0
}

function stemOf(relPath: string): string {
  return relPath.replace(/\.md$/i, '')
}

function baseName(relPath: string): string {
  return stemOf(relPath.slice(relPath.lastIndexOf('/') + 1))
}

/** The note a link target names; a `#heading` or `^block` after the name addresses a place inside it. */
export function resolveName(index: Map<string, string>, target: string): string | null {
  const bare = nameKey(target.split(/[#^]/)[0].replace(/\.md$/i, ''))
  if (!bare) return null
  return index.get(bare) ?? null
}
