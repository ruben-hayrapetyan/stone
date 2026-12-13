/**
 * The lines of a note that link to another, for the Links panel. A backlink
 * used to show the top of the linking note, which says nothing about why it
 * links; the line that does is the context worth reading, and clicking it
 * opens the note there.
 */

import { blankHtmlComments, proseLines, visibleText } from './visible-text'
import { LINK_NAME, LINK_REST } from './sections'
import { decodePath, LINK_INSIDE, linkDestination } from './markdown-link'

export interface LinkLine {
  /** From 0. */
  line: number
  text: string
}

/** Wikilinks and embeds, then markdown links. */
// A path may hold balanced brackets, `pic%20(1).png`, as CommonMark reads it (decision 199).
const TOKEN = new RegExp(String.raw`!?\[\[(${LINK_NAME})(?:${LINK_REST})?\]\]|\[[^\]]*\]\((${LINK_INSIDE})\)`, 'g')
const SCHEME = /^[a-z][a-z0-9+.-]*:/i
/** Room for a line in the panel; longer ones are cut around the link. */
const SHOWN = 160

/** The name a token links to: a wikilink's, or a markdown link's note path without `.md`; null for anything else. */
function linkName([, wikiName, inside]: RegExpMatchArray): string | null {
  if (wikiName !== undefined) return wikiName.trim()
  const path = linkDestination(inside).href.split('#')[0]
  if (SCHEME.test(path) || !/\.md$/i.test(path)) return null
  return decodePath(path).replace(/\.md$/i, '')
}

function excerpt(line: string, at: number): string {
  const text = line.trim()
  if (text.length <= SHOWN) return text
  const start = Math.max(0, Math.min(at - SHOWN / 2, line.length - SHOWN))
  return `${start > 0 ? '…' : ''}${line.slice(start, start + SHOWN).trim()}${start + SHOWN < line.length ? '…' : ''}`
}

/**
 * Each line that links to the note `pointsHere` recognises by name, once. Lines are read as the index reads them,
 * code blocks by the fence rule and code spans and asides blanked, so a link that does not count is never shown
 * as the reason for one that does (decision 245).
 */
export function linkLines(content: string, pointsHere: (name: string) => boolean): LinkLine[] {
  const found: LinkLine[] = []
  const lines = content.split('\n')
  const prose = proseLines(lines)
  // A link in an HTML comment does not count (decision 486).
  const shown = blankHtmlComments(lines)
  lines.forEach((line, index) => {
    if (!prose[index]) return
    for (const match of visibleText(shown[index]).matchAll(TOKEN)) {
      const name = linkName(match)
      if (name !== null && pointsHere(name)) {
        found.push({ line: index, text: excerpt(line, match.index) })
        return
      }
    }
  })
  return found
}

/**
 * The rows the Links panel lists for the notes linking here: each line that links, or the note alone until its lines
 * are read. Its count counted the notes, so a note linking from two lines read "1 linked mention" over two rows,
 * where unlinked mentions are counted by the line (decision 432).
 */
export function linkedRows<Source extends { relPath: string }, Line extends { relPath: string }>(
  sources: readonly Source[],
  lines: readonly Line[]
): { source: Source; line: Line | null }[] {
  return sources.flatMap((source): { source: Source; line: Line | null }[] => {
    const own = lines.filter((line) => line.relPath === source.relPath)
    return own.length > 0 ? own.map((line) => ({ source, line })) : [{ source, line: null }]
  })
}
