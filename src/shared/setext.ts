import { frontmatterLines, proseLines } from './visible-text'

/**
 * Setext headings: words underlined with `===`, a top heading, or with `---`, a second-level one, as CommonMark,
 * GitHub and VS Code read them (decision 490). Every reader looked for `#` alone: a README that began "Stone" over
 * "=====" was titled by its file name, left out of the Outline, and exported as "Stone =====", and a link to a
 * section under one found nothing.
 */

export const UNDERLINE = /^ {0,3}(?:(=+)|-+)[ \t]*$/
/** A `#` heading or a rule: a block of its own, so words after it begin a new paragraph. */
const OWN_BLOCK = /^ {0,3}(?:#{1,6}(?:[ \t]|$)|(?:\*[ \t]*){3,}$|(?:_[ \t]*){3,}$|(?:-[ \t]*){3,}$)/
/** A list item, a quote, a table row or HTML: the words after it, up to a blank line, are its own. */
const CONTAINER = /^[ \t]*(?:[-*+](?:[ \t]|$)|\d{1,9}[.)](?:[ \t]|$)|>|\||<)/
/** Code, where no paragraph is open to continue. */
const INDENTED_CODE = /^(?: {4}|\t)/

const NONE = -1
const CONTAINED = -2

export interface SetextHeading {
  /** The line its words start on, from 0. */
  start: number
  /** The line of its `===` or `---`. */
  underline: number
  level: 1 | 2
}

/**
 * Each setext heading in the lines. Words under a list item or a quote are never a heading of the note's own, as
 * CommonMark has it: an underline can't continue them. Nor is anything in the frontmatter, code or a `%%` block.
 */
export function setextHeadings(lines: readonly string[]): SetextHeading[] {
  const found: SetextHeading[] = []
  const body = frontmatterLines(lines.join('\n'))
  const prose = proseLines(lines.slice(body))
  // Where the paragraph being read began, or NONE, or CONTAINED while the words belong to a list or a quote.
  let start = NONE
  for (let i = body; i < lines.length; i++) {
    const line = lines[i]
    const underline = UNDERLINE.exec(line)
    if (!prose[i - body] || line.trim() === '') start = NONE
    else if (underline && start >= 0) {
      found.push({ start, underline: i, level: underline[1] ? 1 : 2 })
      start = NONE
    } else if (OWN_BLOCK.test(line)) start = NONE
    else if (CONTAINER.test(line)) start = CONTAINED
    else if (start === NONE) start = INDENTED_CODE.test(line) ? CONTAINED : i
  }
  return found
}

/**
 * The lines with each setext heading written as a `#` one: its words on the line they start, the rest of them and
 * the underline left blank. A reader of `#` headings then finds it where the words begin, and every line keeps its
 * number. The closing hashes keep a `#` the words end in as words (decision 289).
 */
export function setextAsAtx(lines: readonly string[]): string[] {
  const out = [...lines]
  for (const { start, underline, level } of setextHeadings(lines)) {
    const marks = '#'.repeat(level)
    const words = lines.slice(start, underline).map((part) => part.trim()).join(' ')
    out[start] = `${marks} ${words} ${marks}`
    out.fill('', start + 1, underline + 1)
  }
  return out
}
