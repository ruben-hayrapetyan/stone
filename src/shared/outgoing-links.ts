import { embedKind } from './attachments'
import { nameKey, resolveName } from './link-index'
import { splitTarget } from './sections'

/** Where a note's links go: the notes there, and the names that no note has yet. */
export interface OutgoingLinks {
  /** In the order first linked. */
  notes: string[]
  /** As first written. */
  missing: string[]
}

/**
 * The notes a note links to or embeds, each once, for the Links panel, which listed only the links to a note
 * (decision 606). The note's own headings and blocks, and pictures and other files, are no note to list.
 */
export function outgoingLinks(
  note: { relPath: string; links: string[]; embeds: string[] },
  index: Map<string, string>
): OutgoingLinks {
  const notes: string[] = []
  const missing = new Map<string, string>()
  for (const target of [...note.links, ...note.embeds]) {
    const { name } = splitTarget(target)
    if (!name.trim() || embedKind(name) !== 'note') continue
    const relPath = resolveName(index, name)
    if (relPath === null) {
      if (!missing.has(nameKey(name))) missing.set(nameKey(name), name.trim())
    } else if (relPath !== note.relPath && !notes.includes(relPath)) {
      notes.push(relPath)
    }
  }
  return { notes, missing: [...missing.values()] }
}
