/**
 * HTML to markdown, without a DOM.
 *
 * The importer needs this for Evernote and saved web pages; the clipper needs
 * it for whatever a browser hands over. Neither runs in a window, so there is
 * no `document` to parse with, and pulling in a full HTML parser to convert
 * what is usually one article's worth of markup is not worth the dependency.
 *
 * The rewrites run in a fixed order because they are not independent: block
 * structure has to be resolved before inline marks, and every tag-eating rule
 * has to come after the rules that read attributes off those tags.
 */

import { githubAlerts, notionHtmlCallouts } from './html-alerts'
import { blockBreaks, blockStarts, convertLists } from './html-blocks'
import { codeLanguage } from './html-code-language'
import { decodeEntities } from './html-entities'
import { inlineMarks, restoreTags, withoutBoldAround, writeMarks } from './html-inline'
import { mathJaxScripts, texMaths } from './html-maths'
import { tableRows } from './html-tables'
import { withoutUnseen } from './html-unseen'
import { withoutPermalinks } from './html-permalinks'
import { videoFrames } from './html-video'
import { HELD_BRACKETS, escapeTextMarks, holdTextMarks, releaseTextMarks } from './text-escapes'

// An older note's to-do at the start of a list item, past the blocks Evernote wraps an item's text in.
const ITEM_TODO_RE = /(<li\b[^>]*)>((?:\s|<(?:div|p|span)\b[^>]*>)*)<en-todo\b([^>]*?)\/?>(?:<\/en-todo>)?/gi

// A box at the start of a list item, past the paragraph or label a page wraps the item's words in.
const ITEM_BOX_RE = /(<li\b[^>]*>)((?:\s|<(?:div|p|span|label)\b[^>]*>)*)<input\b([^>]*)>/gi

// Notion's HTML export draws a to-do's box as an empty `<div>`, which came in as nothing, so whether a to-do was done
// was lost (decision 395).
const NOTION_BOX_RE = /(<li\b[^>]*>)\s*<div\b[^>]*\bcheckbox-(on|off)\b[^>]*>\s*<\/div>\s*/gi

// Notion's HTML export writes a multi-select's values side by side, each a span only its style draws apart, so a
// page tagged "Urgent" and "Work" came in tagged "UrgentWork" (decision 410).
const NOTION_VALUE_RE = /(<span\b[^>]*\bselected-value\b[^>]*>[^<]*<\/span>)(?=\s*<span\b[^>]*\bselected-value\b)/gi

/**
 * A list item that starts with a checkbox, as a task, ticked or not. GitHub and most sites draw a task list so, and
 * the box was dropped with the other tags, so whether a task was done was lost (decision 381). Any other box at an
 * item's start goes, as before.
 */
function boxedItem(_match: string, item: string, wrappers: string, attributes: string): string {
  const spaced = ` ${attributes}`
  if (!/\stype\s*=\s*["']?checkbox\b/i.test(spaced)) return `${item}${wrappers}`
  return `${item}${wrappers}${/\schecked(?![\w-])/i.test(spaced) ? '[x]' : '[ ]'} `
}

/**
 * The most of `counts`. Handed to `Math.max` each as an argument of its own, 120,000 of them, a long table's rows,
 * ran the call stack out (decision 412).
 */
const most = (counts: number[]): number => counts.reduce((found, count) => Math.max(found, count), 0)

/** A fence longer than any run of backticks in the code, so the code cannot close it early. */
function fenceFor(code: string): string {
  const longest = most([...code.matchAll(/`+/g)].map((run) => run[0].length))
  return '`'.repeat(Math.max(3, longest + 1))
}

// Where a table of words was, its rows and its cells, marked so that the rules below convert only what the cells hold.
const TABLE_START = '\u{E010}'
const TABLE_END = '\u{E011}'
const ROW = '\u{E012}'
const CELL_END = '\u{E013}'

// Blocks in its cells make a table a layout rather than a grid of words. A `<div>` or `<p>` does not, as Evernote
// puts one in every cell.
const BLOCK_IN_CELL_RE = /<(?:ul|ol|li|pre|h[1-6]|blockquote|hr|en-crypt)\b/i

/**
 * Each table of words, innermost first, marked for `writeTables`: two columns or more, and no blocks in its cells.
 * Its cells had run together, "Name" and "Qty" read "NameQty" (decision 335).
 */
const PRE_BLOCK_RE = /<pre\b[^>]*>[\s\S]*?<\/pre>/gi

const preLines = (block: string): string[] =>
  block.replace(BREAK_RE, '\n').replace(/<[^>]+>/g, '').replace(/\s+$/, '').split('\n')

/**
 * The code of a table that sets it beside its line numbers, as Hexo, Pygments and Jekyll's Rouge do: two `<pre>`, the
 * first numbering the second's lines one by one. The numbers came in as a code block of their own (decision 388).
 */
function numberedCode(table: string): string | null {
  const blocks = table.match(PRE_BLOCK_RE)
  if (blocks?.length !== 2) return null
  const numbers = preLines(blocks[0]).map((line) => line.trim())
  const first = Number(numbers[0])
  const counted = numbers.every((number, index) => /^\d+$/.test(number) && Number(number) === first + index)
  return counted && numbers.length === preLines(blocks[1]).length ? blocks[1] : null
}

function markTables(html: string): string {
  return html.replace(/<table\b[^>]*>((?:(?!<table\b)[\s\S])*?)<\/table>/gi, (whole: string, inner: string) => {
    const code = numberedCode(inner)
    if (code) return code
    const rows = tableRows(inner)
    if (most(rows.map((cells) => cells.length)) < 2 || BLOCK_IN_CELL_RE.test(inner)) return whole
    const caption = /<caption\b[^>]*>([\s\S]*?)<\/caption>/i.exec(inner)?.[1]
    const grid = rows.map((cells) => ROW + cells.map((cell) => cell + CELL_END).join('')).join('')
    return `${caption ? `\n\n${caption}\n\n` : ''}${TABLE_START}${grid}${TABLE_END}`
  })
}

const cellText = (cell: string): string => cell.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|')

// The start of a line inside quotes and list items: the quotes' marks, the indent, and an item's marker.
const CONTAINERS_RE = /^((?:[ \t]*>[ \t]?)*)([ \t]*)((?:[-*+]|\d{1,9}[.)])[ \t]+)?/

/**
 * What each line of a block inside the quotes and list items a line starts in is written after: the quotes' marks,
 * and the indent of an item's words. A space alone is the page's own, one its source's line breaks left, where an
 * item's words are two spaces in at least.
 */
function continuation(lineStart: string): string {
  const [, quotes, indent, marker = ''] = CONTAINERS_RE.exec(lineStart)!
  const kept = marker || indent.length > 1 ? indent : ''
  return quotes + kept + ' '.repeat(marker.length)
}

/**
 * Each marked table as a markdown table, its first row the header and each cell on one line, inside the quotes and
 * list items its line is in. The quote's `> ` and the item's indent had gone before the marked line alone, so the
 * rows came out at the margin, ending the list or splitting the quote in two (third audit, import 15).
 */
function writeTables(text: string): string {
  return text.replace(/\u{E010}([^\u{E011}]*)\u{E011}/gu, (_m, grid: string, at: number) => {
    const lineStart = text.slice(text.lastIndexOf('\n', at) + 1, at)
    const prefix = continuation(lineStart)
    const blank = prefix.trimEnd()
    // A table that starts an item starts on the item's line: an item opening with a blank line is empty.
    const startsItem = prefix.length === lineStart.length && CONTAINERS_RE.exec(lineStart)![3] !== undefined
    const rows = grid.split(ROW).slice(1).map((row) => row.split(CELL_END).slice(0, -1).map(cellText))
    const width = most(rows.map((cells) => cells.length))
    const line = (cells: string[]): string =>
      `${prefix}| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`
    const rule = line(Array<string>(width).fill('---'))
    const table = [line(rows[0]), rule, ...rows.slice(1).map(line)].join('\n')
    return `${startsItem ? table.slice(prefix.length) : `\n${blank}\n${table}`}\n${blank}\n${prefix}`
  })
}

// Evernote's code block: a `<div>` styled `-en-codeblock:true` holding a `<div>` for each line, a line's text never
// crossing another `<div>` tag so that a block left open cannot set the pattern backtracking.
const EVERNOTE_LINE = String.raw`<div\b[^>]*>((?:(?!<\/?div\b)[\s\S])*)<\/div>`
const EVERNOTE_CODE_RE = new RegExp(
  String.raw`<div\b[^>]*-en-codeblock\s*:\s*true[^>]*>((?:\s*${EVERNOTE_LINE})*)\s*<\/div>`,
  'gi'
)

/** Each Evernote code block as a `<pre>`; its lines came in as paragraphs, `# a comment` a heading (decision 336). */
function evernoteCode(html: string): string {
  return html.replace(EVERNOTE_CODE_RE, (_m, lines: string) => {
    const texts = [...lines.matchAll(new RegExp(EVERNOTE_LINE, 'gi'))].map((line) => line[1])
    return `<pre>${texts.join('\n').replace(/<br\s*\/?>/gi, '')}</pre>`
  })
}

/**
 * A quote's lines, each behind `>`, its paragraphs and lists read before its tags go: stripped first, "One." and
 * "Two." ran together, and a list lost its bullets (decision 337).
 */
function quoteBlock(inner: string): string {
  const text = blockStarts(convertLists(blockBreaks(inner)).replace(/<[^>]+>/g, ''))
  const lines = text
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    // A callout's kind stands right above its body, as GitHub's alerts are written (decision 390).
    .replace(/^(\[![\w-]+\])\n\n/, '$1\n')
  return `\n\n${lines.split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n')}\n\n`
}

const INNERMOST_QUOTE_RE = /<blockquote\b[^>]*>((?:(?!<blockquote\b)[\s\S])*?)<\/blockquote>/gi

// A tag that starts or ends a block, around which a browser shows no space.
const BLOCK_NAMES = [
  'p|div|ul|ol|li|h[1-6]|blockquote|pre|hr|br',
  'table|thead|tbody|tfoot|tr|td|th|caption',
  'section|article|header|main|figure|figcaption|en-note',
  'address|details|summary|dl|dt|dd'
].join('|')
const BLOCK_TAG = String.raw`<\/?(?:${BLOCK_NAMES})\b[^>]*>`
// HTML's own whitespace; a no-break space is a character, kept as it is.
const SPACE = '[ \\t\\n\\r\\f]'
// What a `<pre>` holds runs to its end or to the next `<pre>`: read to the end of the page, a page of `<pre>` left
// open took each of them that far.
const PRE_INSIDE = String.raw`(?:(?!<\/?pre\b)[\s\S])*`
// With the wrappers that open just before it, where a page may name its language (decision 389).
const PRE_RE = new RegExp(String.raw`((?:<(?:div|figure)\b[^>]*>\s*)*)<pre\b([^>]*)>(${PRE_INSIDE})<\/pre>`, 'gi')
// Any other tag is passed over whole: a browser reads an attribute's spaces as they are written (decision 353).
const SOURCE_SPACE_RE = new RegExp(
  String.raw`(<pre\b[^>]*>${PRE_INSIDE}<\/pre>)|${SPACE}*(${BLOCK_TAG})${SPACE}*|(<[^>]*>)|${SPACE}+`,
  'gi'
)

/**
 * The spaces of a page's source as a browser shows them, outside `<pre>`: none around a block's tags, and one for any
 * other run. A page's source is indented, so a list item came in behind six spaces, which markdown reads as code
 * (decision 338).
 */
function collapseSpaces(html: string): string {
  return html.replace(
    SOURCE_SPACE_RE,
    (_m, pre: string | undefined, block: string | undefined, tag: string | undefined) => pre ?? block ?? tag ?? ' '
  )
}

const NO_BREAK_SPACE = String.raw`(?:&nbsp;|&#0*160;|&#x0*a0;|\u00a0)`
// A line's no-break spaces at its start, after any quote marks.
const NO_BREAK_INDENT_RE = new RegExp(String.raw`^((?:> ?)*)(${NO_BREAK_SPACE}+)`, 'i')
const FENCE_LINE_RE = /^(?:> ?)*(`{3,}|~{3,})/

/**
 * Each line's leading no-break spaces, outside code, written as the character itself. Read as plain spaces, four of
 * them, as Evernote and Word write a Tab and many pages indent, made the paragraph code, its marks and links shown as
 * written (third audit, import 13); markdown counts no no-break space as an indent, and the line still shows one. In
 * code they are the plain spaces they look like.
 */
function noBreakIndents(markdown: string): string {
  let fence: string | null = null
  return markdown
    .split('\n')
    .map((line) => {
      const mark = FENCE_LINE_RE.exec(line)?.[1]
      if (mark && fence === null) fence = mark
      else if (mark && mark[0] === fence?.[0] && mark.length >= fence.length) fence = null
      else if (fence !== null) return line
      if (mark) return line
      return line.replace(NO_BREAK_INDENT_RE, (_m, quote: string, spaces: string) => {
        return quote + '\u00a0'.repeat(spaces.match(new RegExp(NO_BREAK_SPACE, 'gi'))!.length)
      })
    })
    .join('\n')
}

export interface HtmlToMarkdownOptions {
  /** Rewrite a resolved image or link URL, e.g. to a vault-relative path. */
  rewriteUrl?: (url: string, kind: 'image' | 'link') => string
  /** Evernote's checkbox element, which only the importer sees. */
  evernoteTodos?: boolean
}

// The inline marks written around their text, trimmed: bold, italics, strikes, highlights, underline, raised and
// lowered text, and links.
const MARK_OPEN_SPACE_RE = /(<(?:b|strong|i|em|s|del|strike|mark|u|ins|sup|sub|a)\b[^>]*>)(\s+)/gi
const MARK_CLOSE_SPACE_RE = /(\s+)(<\/(?:b|strong|i|em|s|del|strike|mark|u|ins|sup|sub|a)>)/gi
const EMPTY_MARK_RE = /<(b|strong|i|em|s|del|strike|mark|u|ins|sup|sub|a)\b[^>]*><\/\1>/gi

// Evernote's highlight: a span styled `--en-highlight` in Evernote 10, `-evernote-highlight:true` before it. One
// holding another span is passed over, as its end could not be told from the inner one's.
const EVERNOTE_HIGHLIGHT_RE =
  /<span\b[^>]*(?:--en-highlight|-evernote-highlight\s*:\s*true)[^>]*>((?:(?!<\/?span\b)[\s\S])*)<\/span>/gi

/**
 * The spaces at a mark's edges, stood outside it, where the space step merges them with any beside them. A mark is
 * written around its text trimmed, so `<b>Note: </b>text` came in as `**Note:**text` (decision 352). A mark left
 * empty goes, or it would hold apart the spaces on either side of it.
 */
function edgeSpacesOutside(html: string): string {
  let out = html
  // Marks inside marks hand a space out one at a time.
  for (let last = ''; out !== last; ) {
    last = out
    out = out.replace(MARK_OPEN_SPACE_RE, '$2$1').replace(MARK_CLOSE_SPACE_RE, '$2$1').replace(EMPTY_MARK_RE, '')
  }
  return out
}

const EN_CRYPT_RE = /<en-crypt\b([^>]*)>([\s\S]*?)<\/en-crypt>/gi

/**
 * Evernote's encrypted text, as a callout that says what it is. Its tags were stripped and the cipher came in as a
 * line of gibberish (decision 343); the cipher is kept, as nothing else can open it.
 */
function encryptedBlock(_match: string, attributes: string, cipher: string): string {
  const hint = /\bhint=["']([^"']*)["']/i.exec(attributes)?.[1].trim()
  const title = hint ? `Encrypted in Evernote, hint: ${hint}` : 'Encrypted in Evernote'
  return `\n\n> [!warning] ${title}\n>\n> \`${cipher.replace(/\s+/g, '')}\`\n\n`
}

/**
 * An address as markdown reads it, whole: a space ended it, so `<img src="My Photo.png">` came in as text, and an
 * import never pointed it at the file it copied (decision 353).
 */
const markdownAddress = (url: string): string => url.replace(/\s/g, encodeURIComponent)

/** An attribute's value, read by its whole name, so that `src` is not read out of `data-src`. */
function attributeOf(tag: string, name: string): string | undefined {
  return new RegExp(String.raw`\s${name}\s*=\s*["']([^"']*)["']`, 'i').exec(tag)?.[1]
}

// Where a page that loads its pictures late keeps a picture's address till then, its `src` showing a placeholder.
const LATE_SOURCES = ['data-src', 'data-lazy-src', 'data-original']

/**
 * A picture's address: the one a page that loads it late keeps waiting, then its own, then the first of its sizes.
 * A clip took the placeholder a page shows below the fold, and a picture given only sizes was lost (decision 362).
 */
function pictureAddress(tag: string): string {
  const late = LATE_SOURCES.map((name) => attributeOf(tag, name)?.trim()).find(Boolean)
  const sizes = attributeOf(tag, 'srcset') ?? attributeOf(tag, 'data-srcset') ?? ''
  return late || attributeOf(tag, 'src')?.trim() || sizes.trim().split(/[\s,]+/)[0]
}

const BREAK_RE = /<br\s*\/?>/gi

/**
 * A blank line in code, held as a character till the end: the note's own blank lines are squeezed, and Python's
 * two between functions came in as one (decision 387).
 */
const BLANK_CODE_LINE = '\u{E017}'

// The spaces after it are taken too, or the words that follow would start their line with one.
const MEDIA_RE = /<(video|audio)\b([^>]*)>([\s\S]*?)<\/\1>\s*/gi

/**
 * A film's or a sound's address: its own, then its first source's. Its tags were stripped and the words inside it
 * kept, which only a browser that cannot play it shows, and nothing led to it (decision 374).
 */
function mediaAddress(attributes: string, inner: string): string | undefined {
  const source = /<source\b[^>]*>/i.exec(inner)?.[0] ?? ''
  return attributeOf(attributes, 'src')?.trim() || attributeOf(source, 'src')?.trim()
}

// A picture written in a link's text and a code span, each passed over whole, or a lone square bracket, the page's
// own held (decision 507).
const LINK_TEXT_PART_RE = new RegExp(
  String.raw`!\[(?:\\.|[^\]\\])*\]\([^)]*\)|(` + '`' + String.raw`+)[\s\S]*?\1|[[\]${HELD_BRACKETS}]`,
  'g'
)

/**
 * A link's text or a picture's description with its square brackets escaped. Wikipedia writes a citation as a link
 * whose text is `[1]`, and `[[1]](...)` read as a link to a note called "1" (decision 354). A picture the link holds
 * keeps its brackets, and so does code, which shows a backslash as written (decision 359).
 */
const escapeBrackets = (text: string): string =>
  text.replace(LINK_TEXT_PART_RE, (part) => (part.length === 1 ? `\\${releaseTextMarks(part)}` : part))

export function htmlToMarkdown(html: string, options: HtmlToMarkdownOptions = {}): string {
  const rewrite = options.rewriteUrl ?? ((url: string) => url)

  // The page's text with its markdown characters held, each escaped at the end where it would be markup (decision 507).
  const seen = holdTextMarks(withoutPermalinks(withoutUnseen(videoFrames(mathJaxScripts(html)))))
  let out = notionHtmlCallouts(githubAlerts(markTables(seen)))

  if (options.evernoteTodos) {
    // A to-do that starts a list item makes the item a task, not a task in a list nested in it (decision 357).
    out = out
      .replace(ITEM_TODO_RE, (_m, item: string, wrappers: string, todo: string) => {
        return `${item} style="--en-checked:${/checked="true"/i.test(todo)}">${wrappers}`
      })
      .replace(/<en-todo[^>]*checked="true"[^>]*\/?>/gi, '- [x] ')
      .replace(/<en-todo[^>]*\/?>/gi, '- [ ] ')
  }

  // A highlight came in as plain text; Stone shows `==text==` as one (decision 361).
  out = out
    .replace(EVERNOTE_HIGHLIGHT_RE, '<mark>$1</mark>')
    .replace(ITEM_BOX_RE, boxedItem)
    .replace(NOTION_BOX_RE, (_m, item: string, state: string) => `${item}${state === 'on' ? '[x]' : '[ ]'} `)
    .replace(NOTION_VALUE_RE, '$1, ')
  out = texMaths(collapseSpaces(edgeSpacesOutside(evernoteCode(out)))).replace(EN_CRYPT_RE, encryptedBlock)

  // Fenced code first: everything below would otherwise chew up the markup
  // that happens to be *inside* a code sample. Its entities stay encoded until
  // the end: decoded here, a sample's `&lt;div&gt;` became a tag that the rules
  // below removed (decision 333).
  // A `<br>` in code was stripped with the other tags, joining the lines it divided (decision 375).
  // Only the blank lines around it go: trimmed whole, a sample lost its first line's indent (decision 387).
  out = out.replace(PRE_RE, (_m, wrappers: string, attributes: string, inner: string) => {
    const code = inner.replace(BREAK_RE, '\n').replace(/<[^>]+>/g, '').replace(/^(?:[ \t]*\n)+/, '').trimEnd()
    const codeAttributes = /^\s*<code([^>]*)>/i.exec(inner)?.[1] ?? ''
    const fence = fenceFor(decodeEntities(code))
    const held = code.replace(/^[ \t]*$/gm, BLANK_CODE_LINE)
    return `${wrappers}\n\n${fence}${codeLanguage(wrappers, attributes, codeAttributes)}\n${held}\n${fence}\n\n`
  })
  out = out.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
    const code = inner.replace(BREAK_RE, ' ').replace(/<[^>]+>/g, '')
    return decodeEntities(code).includes('`') ? `\`\` ${code} \`\`` : `\`${code}\``
  })

  // Attribute-reading rules, before anything strips tags.
  out = out.replace(/<img\b[^>]*>/gi, (tag) => {
    const address = pictureAddress(tag)
    if (!address) return ''
    const alt = attributeOf(tag, 'alt') ?? ''
    return `\n![${escapeBrackets(alt)}](${markdownAddress(rewrite(address, 'image'))})\n`
  })
  out = out.replace(MEDIA_RE, (_m, _name, attributes: string, inner: string) => {
    const address = mediaAddress(attributes, inner)
    return address ? `\n\n${markdownAddress(rewrite(address, 'link'))}\n\n` : ''
  })
  out = inlineMarks(out.replace(BREAK_RE, '\n'), (href, text) => {
    if (!text) return ''
    const address = markdownAddress(rewrite(href.trim(), 'link'))
    // A link whose text is its own URL reads better bare.
    return releaseTextMarks(text) === href.trim() ? address : `[${escapeBrackets(text)}](${address})`
  })

  // Headings before quotes, which strip the tags of what they hold: a quoted heading lost its level (decision 384).
  out = out.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level: string, inner: string) => {
    // A picture or a line break in it was a line of its own, which ended the heading there (decision 384).
    const words = inner.replace(/<[^>]+>/g, '').replace(/\s*\n\s*/g, ' ').trim()
    const text = withoutBoldAround(words)
    return text ? `\n\n${'#'.repeat(Number(level))} ${text}\n\n` : '\n'
  })

  out = out.replace(/<hr[^>]*>/gi, '\n\n---\n\n')
  // The innermost quote first: the outer one ended at the inner one's end, so a reply's own words after the quote
  // it answered fell out of its quote (decision 383).
  for (let last = ''; out !== last; ) {
    last = out
    out = out.replace(INNERMOST_QUOTE_RE, (_m, inner: string) => quoteBlock(inner))
  }

  // The cells of a table that is no grid of words stand apart, as paragraphs.
  out = writeTables(blockStarts(convertLists(blockBreaks(out)).replace(/<[^>]+>/g, '')))

  const markdown = decodeEntities(noBreakIndents(out))
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    // Blank lines of a quote, as a table inside one writes, read as one, as blank lines outside it do.
    .replace(/^([> ]*>)\n(?:\1\n)+/gm, '$1\n')
    .trim()
    // With the indent or the quote's `> ` written before it, so a blank line is blank.
    .replace(new RegExp(`[ \t]*${BLANK_CODE_LINE}`, 'gu'), '')
  return escapeTextMarks(writeMarks(restoreTags(markdown)))
}
