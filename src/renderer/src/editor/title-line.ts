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
import { headingNamesNote } from '@shared/note-excerpt'
import { noteFileName, treeLabel } from '../lib/tree-label'

/** The part of a CodeMirror document these functions read, so tests can build one from lines. */
interface Lines {
  readonly lines: number
  line(n: number): { readonly text: string; readonly from: number }
  readonly length: number
}

const HEADING = /^ {0,3}#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/
/** The underline of a first-level heading written in words over `===`. */
const SETEXT_RULE = /^ {0,3}=+[ \t]*$/

/** The last line of the leading YAML block, or 0 when there is none, read as the live preview reads it. */
function frontmatterEnd(doc: Lines): number {
  if (doc.lines < 2 || doc.line(1).text.trim() !== '---') return 0
  for (let n = 2; n <= doc.lines; n++) {
    if (doc.line(n).text.trim() === '---') return n
  }
  return 0
}


/**
 * The lines to hide: a first heading that says the note's name (its file name,
 * or a daily note's date as the tree shows it) and the blank lines under it.
 * Null when there is none, or when hiding it would leave no line to type on.
 */
export function repeatedTitle(doc: Lines, relPath: string): { fromLine: number; toLine: number } | null {
  const fromLine = frontmatterEnd(doc) + 1
  if (fromLine >= doc.lines) return null
  const first = doc.line(fromLine).text
  const heading = HEADING.exec(first)
  // Words over `===` are a first-level heading too, and were shown under the title they repeat (third audit,
  // editor 12); the underline goes with them.
  const underlined = !heading && first.trim() !== '' && SETEXT_RULE.test(doc.line(fromLine + 1).text)
  const words = heading ? heading[1] : underlined ? first.trim() : null
  if (words === null) return null
  if (!headingNamesNote(words, noteFileName(relPath)) && !headingNamesNote(words, treeLabel(relPath))) return null
  let toLine = underlined ? fromLine + 1 : fromLine
  if (toLine >= doc.lines) return null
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

/**
 * The line, from 0, that `openingCaret` is on: where a note made with a body opens. Opened at line 0, a note a view
 * made with its filters' frontmatter took the first words typed in front of it (third audit, canvas-views 3).
 */
export function openingLine(text: string, relPath: string): number {
  return text.slice(0, openingCaret(text, relPath)).split(/\r\n|\r|\n/).length - 1
}
