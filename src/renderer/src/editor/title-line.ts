/**
 * Where a note's first heading only repeats its name.
 *
 * The title field above the editor shows the note's file name, so a note that
 * begins `# Launch plan` showed "Launch plan" twice, one above the other. Most
 * markdown vaults begin their notes that way. That heading is hidden until the
 * caret goes to it, and a note opens below it. Nothing in the file changes,
 * and a heading that says anything else is the note's own and stays.
 */
import { Text } from '@codemirror/state'
import { noteFileName, treeLabel } from '../lib/tree-label'

/** The part of a CodeMirror document these functions read, so tests can build one from lines. */
interface Lines {
  readonly lines: number
  line(n: number): { readonly text: string; readonly from: number }
  readonly length: number
}

const HEADING = /^#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/

/** The last line of the leading YAML block, or 0 when there is none, read as the live preview reads it. */
function frontmatterEnd(doc: Lines): number {
  if (doc.lines < 2 || doc.line(1).text.trim() !== '---') return 0
  for (let n = 2; n <= doc.lines; n++) {
    if (doc.line(n).text.trim() === '---') return n
  }
  return 0
}

const sameWords = (a: string, b: string): boolean =>
  a.trim().replace(/\s+/g, ' ').toLocaleLowerCase() === b.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/**
 * The lines to hide: a first heading that says the note's name (its file name,
 * or a daily note's date as the tree shows it) and the blank lines under it.
 * Null when there is none, or when hiding it would leave no line to type on.
 */
export function repeatedTitle(doc: Lines, relPath: string): { fromLine: number; toLine: number } | null {
  const fromLine = frontmatterEnd(doc) + 1
  if (fromLine >= doc.lines) return null
  const heading = HEADING.exec(doc.line(fromLine).text)
  if (!heading || heading[1].trim() === '') return null
  if (!sameWords(heading[1], noteFileName(relPath)) && !sameWords(heading[1], treeLabel(relPath))) return null
  let toLine = fromLine
  while (toLine + 1 < doc.lines && doc.line(toLine + 1).text.trim() === '') toLine++
  return { fromLine, toLine }
}

/**
 * Where the caret starts when a note opens: below the frontmatter, and below a
 * heading that repeats the name, since a caret inside either would show it.
 */
export function openingCaret(text: string, relPath: string): number {
  const doc = Text.of(text.split(/\r\n|\r|\n/))
  const title = repeatedTitle(doc, relPath)
  if (title) return doc.line(title.toLine + 1).from
  const front = frontmatterEnd(doc)
  if (front === 0) return 0
  return front < doc.lines ? doc.line(front + 1).from : doc.length
}
