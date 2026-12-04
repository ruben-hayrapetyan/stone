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
 */
export function buildLinkIndex(notes: Iterable<Nameable>): Map<string, string> {
  const index = new Map<string, string>()
  const claim = (name: string, relPath: string, overwrite = false): void => {
    const key = name.trim().toLowerCase()
    if (!key) return
    if (overwrite || !index.has(key)) index.set(key, relPath)
  }
  const all = [...notes]
  for (const note of all) {
    for (const alias of note.aliases) claim(alias, note.relPath)
    claim(note.title, note.relPath)
  }
  for (const note of all) claim(baseName(note.relPath), note.relPath)
  for (const note of all) claim(note.relPath.replace(/\.md$/i, ''), note.relPath, true)
  return index
}

function baseName(relPath: string): string {
  return relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

/** The note a link target names; a `#heading` or `^block` after the name addresses a place inside it. */
export function resolveName(index: Map<string, string>, target: string): string | null {
  const bare = target.split(/[#^]/)[0].replace(/\.md$/i, '').trim().toLowerCase()
  if (!bare) return null
  return index.get(bare) ?? null
}
