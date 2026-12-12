/**
 * The block structure of HTML taken to markdown: where paragraphs break, and lists with what their items hold. The
 * converter in `html-markdown.ts` runs these once the rules that read tags' attributes have written theirs.
 */

// The blocks that stand apart from what is beside them, once the converter's other rules have written theirs.
const PARAGRAPH_NAMES = 'p|div|section|article|header|main|figure|figcaption|address|details|summary|dl|dt|dd|caption'
const PARAGRAPH_OPEN_RE = new RegExp(String.raw`<(?:${PARAGRAPH_NAMES})\b[^>]*>`, 'gi')
const PARAGRAPH_CLOSE_RE = new RegExp(String.raw`<\/(?:${PARAGRAPH_NAMES}|h[1-6]|tr|td|th|table)>`, 'gi')
// Where a block opened, kept past its tag so it can stand apart from text before it on its line.
const BLOCK_START = '\u{E014}'
// A line that, up to a block's start, holds no text: only a list item's marker, or the marks `html-markdown.ts`
// leaves where a table was, if anything.
const NO_TEXT_YET_RE = /^[\s\u{E010}-\u{E013}]*(?:(?:[-*+]|\d+\.) (?:\[[ x]\] )?)?$/u
// What opens an item, a block's break or start, before its first words.
const ITEM_OPENING_RE = new RegExp(String.raw`^[\s${BLOCK_START}]+`, 'u')
// A block that starts after words on a line.
const BLOCK_AFTER_WORDS_RE = new RegExp(String.raw`(?<=[^\n])${BLOCK_START}`, 'gu')

/** Each block's end a paragraph break, and its start marked for `blockStarts`. */
export function blockBreaks(html: string): string {
  return html.replace(PARAGRAPH_CLOSE_RE, '\n\n').replace(PARAGRAPH_OPEN_RE, BLOCK_START)
}

/**
 * Each block's start a paragraph break after text on its line, and nothing where its line has no text yet, as on a
 * list item's marker. A block opening after text, as Evernote writes a note's first line before its others, ran
 * into that text (decision 358).
 */
export function blockStarts(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const [first, ...blocks] = line.split(BLOCK_START)
      return blocks.reduce((written, block) => {
        const lineSoFar = written.slice(written.lastIndexOf('\n') + 1)
        return NO_TEXT_YET_RE.test(lineSoFar) ? written + block : `${written}\n\n${block}`
      }, first)
    })
    .join('\n')
}

/** An open list: what its next marker is, how wide its last was, and where its open item's text starts. */
interface OpenList {
  ordered: boolean
  next: number
  width: number
  item?: number
}

const LIST_TAG_RE = /(<\/?(?:ul|ol|li)\b[^>]*>)/i
const LIST_TAG_PARTS_RE = /^<(\/?)(\w+)([^>]*)>$/

/**
 * Nested lists, flattened to indentation.
 *
 * The open lists are tracked on a stack rather than by recursing, which keeps
 * this a single pass and degrades sanely on the unbalanced markup that real
 * pages are full of. An ordered list counts its items from its `start`; each
 * was written as a bullet, so a recipe's steps lost their numbers (decision
 * 334). A nested list is indented past its parent's marker, as CommonMark
 * needs to read it as nested, and so is every later line of an item: its
 * second paragraph, or a step's code, came in at the margin, outside the list
 * (decision 360). Block breaks are in by now, so an item's lines are known.
 */
export function convertLists(html: string): string {
  const open: OpenList[] = []
  let written = ''
  let onMarker = false
  html.split(LIST_TAG_RE).forEach((part, i) => {
    if (i % 2 === 0) {
      const indent = open.findLast((list) => list.item !== undefined)?.item
      if (indent === undefined) {
        written += part
        return
      }
      // What opens an item puts nothing before its first words; a block that starts after words is a paragraph of the
      // item, so its break is made here, where the item's lines are set.
      const text = (onMarker ? part.replace(ITEM_OPENING_RE, '') : part).replace(BLOCK_AFTER_WORDS_RE, '\n\n$&')
      if (!text) return
      onMarker = false
      const pad = ' '.repeat(indent)
      written += `${written.endsWith('\n') && !text.startsWith('\n') ? pad : ''}${text.replace(/\n/g, `\n${pad}`)}`
      return
    }
    const [, closing, tag, attributes] = LIST_TAG_PARTS_RE.exec(part)!
    const name = tag.toLowerCase()
    const list = open.at(-1)
    if (name === 'ul' || name === 'ol') {
      const start = Number(/\bstart=["']?(\d+)/i.exec(attributes)?.[1] ?? 1)
      if (closing) open.pop()
      else open.push({ ordered: name === 'ol', next: start, width: 0 })
      written += '\n'
    } else if (closing) {
      if (list) list.item = undefined
      written += '\n'
    } else {
      const marker = list?.ordered ? `${list.next++}. ` : '- '
      const indent = open.slice(0, -1).reduce((sum, outer) => sum + outer.width, 0)
      if (list) Object.assign(list, { width: marker.length, item: indent + marker.length })
      // An item left open, as old pages leave them, ends where the next begins.
      if (written && !written.endsWith('\n')) written += '\n'
      written += `${' '.repeat(indent)}${marker}${taskBox(attributes)}`
      onMarker = true
    }
  })
  return written
}

/**
 * The box of an item in an Evernote checklist, which Evernote 10 marks in the item's style; it came in as a plain
 * bullet, and which items were done was lost (decision 357).
 */
function taskBox(attributes: string): string {
  const checked = /--en-checked\s*:\s*(true|false)/i.exec(attributes)?.[1]
  if (checked === undefined) return ''
  return checked.toLowerCase() === 'true' ? '[x] ' : '[ ] '
}
