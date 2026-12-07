/**
 * Bracket pair colours and indent guides for code blocks, as VS Code draws
 * them. Each line is read on its own with the depth the line before left, so
 * a decoration only has to look at the lines on screen.
 */

export interface BracketMark {
  /** Offset in the line. */
  at: number
  /** How deep the pair is; its colour is this modulo the palette. */
  depth: number
}

const OPENERS = '([{'
const CLOSERS = ')]}'
const QUOTES = '"\'`'

/** The brackets of one line outside strings, and the depth it leaves for the next. */
export function bracketDepths(line: string, depth: number): { marks: BracketMark[]; depth: number } {
  const marks: BracketMark[] = []
  let quote = ''
  for (let at = 0; at < line.length; at++) {
    const ch = line[at]
    if (quote) {
      if (ch === '\\') at++
      else if (ch === quote) quote = ''
    } else if (QUOTES.includes(ch)) quote = ch
    else if (OPENERS.includes(ch)) marks.push({ at, depth: depth++ })
    else if (CLOSERS.includes(ch)) {
      depth = Math.max(0, depth - 1)
      marks.push({ at, depth })
    }
  }
  return { marks, depth }
}

/** The columns of space in front of a line, a tab counted as a full stop: where its wrapped rows start (decision 123). */
export function leadingColumns(line: string, tabSize: number): number {
  let columns = 0
  for (const ch of line) {
    if (ch === ' ') columns++
    else if (ch === '\t') columns += tabSize - (columns % tabSize)
    else break
  }
  return columns
}

function levelOf(line: string, tabSize: number): number {
  return Math.floor(leadingColumns(line, tabSize) / tabSize)
}

/**
 * How many guides each line shows. A blank line takes the smaller of its
 * neighbours' levels, so a guide runs through a gap inside a block and stops
 * at one after it.
 */
export function indentLevels(lines: string[], tabSize: number): number[] {
  const own = lines.map((line) => (line.trim() ? levelOf(line, tabSize) : null))
  const before: number[] = []
  const after: number[] = []
  let last = 0
  own.forEach((level, i) => {
    last = level ?? last
    before[i] = last
  })
  last = 0
  for (let i = own.length - 1; i >= 0; i--) {
    last = own[i] ?? last
    after[i] = last
  }
  return own.map((level, i) => level ?? Math.min(before[i], after[i]))
}

/** Indents of tabs are counted at this width, as is a block with no indent to read. */
export const TAB_WIDTH = 4

/**
 * How many columns one indent is in this block, read from its smallest indent
 * by spaces, as VS Code reads a file's: a block in two-space JavaScript then
 * gets a guide per indent, not one per two.
 */
export function indentWidth(lines: string[]): number {
  const indents = lines.filter((line) => line.trim()).map((line) => /^ */.exec(line)![0].length).filter((n) => n > 0)
  return indents.length ? Math.min(...indents) : TAB_WIDTH
}
