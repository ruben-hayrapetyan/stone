/**
 * Code fences as CommonMark and the editor read them (decision 238). A fence closes only on its own character, at
 * least as many of them, with nothing after; the readers that closed a fence on any fence line ended a four-backtick
 * block at the ```` ``` ```` example inside it and read the rest of the example as prose.
 */

/**
 * The line that opened a fence: its run of backticks or tildes, the info string after it, and how deep in quotes it
 * is. A fence in a callout or a quote is written after its `>` marks (decision 664).
 */
export interface FenceOpening {
  mark: string
  info: string
  depth: number
}

const OPENING = /^\s*(`{3,}|~{3,})(.*)$/
const CLOSING = /^\s*(`{3,}|~{3,})\s*$/
/** One quote mark, with the one space or tab after it that belongs to the mark and not to the text. */
const QUOTE_MARK = /^ {0,3}>[ \t]?/

/** A line's quote marks, up to `most` of them: how many, and how many characters they take. */
function quoteMarks(line: string, most = Infinity): { depth: number; chars: number } {
  let depth = 0
  let chars = 0
  for (let mark = QUOTE_MARK.exec(line); mark && depth < most; mark = QUOTE_MARK.exec(line.slice(chars))) {
    depth++
    chars += mark[0].length
  }
  return { depth, chars }
}

/** The fence a line opens, or null. A backtick fence's info holds no backtick: "```a```" is inline code. */
export function fenceOpening(line: string): FenceOpening | null {
  const quote = quoteMarks(line)
  const match = OPENING.exec(line.slice(quote.chars))
  if (!match || (match[1][0] === '`' && match[2].includes('`'))) return null
  return { mark: match[1], info: match[2].trim(), depth: quote.depth }
}

const TAB_STOP = 4

/** The leading indent of `line`, up to `most` columns: its characters and its columns, a tab reaching the next stop. */
function indentOf(line: string, most: number): { chars: number; columns: number } {
  let columns = 0
  let chars = 0
  while (chars < line.length && (line[chars] === ' ' || line[chars] === '\t')) {
    const next = line[chars] === '\t' ? columns + TAB_STOP - (columns % TAB_STOP) : columns + 1
    if (next > most) break
    columns = next
    chars++
  }
  return { chars, columns }
}

/**
 * A fence's lines without the indent of its opening line, as CommonMark reads them: a block written in under a list
 * item holds its code from the fence's own column, so Python is not handed the item's indent (decision 646).
 */
export function fenceBodyLines(openingLine: string, lines: readonly string[]): string[] {
  const quote = quoteMarks(openingLine)
  const width = indentOf(openingLine.slice(quote.chars), Infinity).columns
  return lines.map((line) => {
    const code = line.slice(quoteMarks(line, quote.depth).chars)
    return code.slice(indentOf(code, width).chars)
  })
}

/** Whether a line closes the fence `opening` began: only a closing line as deep in quotes does. */
export function closesFence(line: string, opening: Pick<FenceOpening, 'mark' | 'depth'>): boolean {
  const quote = quoteMarks(line)
  if (quote.depth !== opening.depth) return false
  const match = CLOSING.exec(line.slice(quote.chars))
  return match !== null && match[1][0] === opening.mark[0] && match[1].length >= opening.mark.length
}
