/**
 * The lines of a note that link to another, for the Links panel. A backlink
 * used to show the top of the linking note, which says nothing about why it
 * links; the line that does is the context worth reading, and clicking it
 * opens the note there.
 */

export interface LinkLine {
  /** From 0. */
  line: number
  text: string
}

const FENCE = /^\s*(```|~~~)/
/** Inline code first, so links inside it are skipped. */
// A path may hold balanced brackets, `pic%20(1).png`, as CommonMark reads it (decision 199).
const TOKEN = /(`+)[^`]*?\1|!?\[\[([^\]|#^]+)[^\]]*\]\]|\[[^\]]*\]\(((?:[^()\s#]|\([^()\s#]*\))+)(?:#[^)\s]*)?\)/g
const SCHEME = /^[a-z][a-z0-9+.-]*:/i
/** Room for a line in the panel; longer ones are cut around the link. */
const SHOWN = 160

function linkName(wikiName: string | undefined, path: string | undefined): string | null {
  if (wikiName !== undefined) return wikiName.trim()
  if (path === undefined || SCHEME.test(path) || !/\.md$/i.test(path)) return null
  try {
    return decodeURIComponent(path).replace(/\.md$/i, '')
  } catch {
    return null
  }
}

function excerpt(line: string, at: number): string {
  const text = line.trim()
  if (text.length <= SHOWN) return text
  const start = Math.max(0, Math.min(at - SHOWN / 2, line.length - SHOWN))
  return `${start > 0 ? '…' : ''}${line.slice(start, start + SHOWN).trim()}${start + SHOWN < line.length ? '…' : ''}`
}

/** Each line that links to the note `pointsHere` recognises by name, once. */
export function linkLines(content: string, pointsHere: (name: string) => boolean): LinkLine[] {
  const found: LinkLine[] = []
  let inCode = false
  content.split('\n').forEach((line, index) => {
    if (FENCE.test(line)) {
      inCode = !inCode
      return
    }
    if (inCode) return
    for (const match of line.matchAll(TOKEN)) {
      const name = match[1] === undefined ? linkName(match[2], match[3]) : null
      if (name !== null && pointsHere(name)) {
        found.push({ line: index, text: excerpt(line, match.index) })
        return
      }
    }
  })
  return found
}
