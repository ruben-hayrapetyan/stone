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

const BLOCK_JUNK = /<(script|style|noscript|svg|iframe|form|nav|footer|aside)[\s\S]*?<\/\1>/gi

function decodeEntities(input: string): string {
  return input
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    // Ampersand last, so a doubly-encoded entity does not decode twice.
    .replace(/&amp;/g, '&')
}

/**
 * Nested lists, flattened to indentation.
 *
 * The open lists are tracked on a stack rather than by recursing, which keeps
 * this a single pass and degrades sanely on the unbalanced markup that real
 * pages are full of. An ordered list counts its items from its `start`; each
 * was written as a bullet, so a recipe's steps lost their numbers (decision
 * 334). A nested list is indented past its parent's marker, as CommonMark
 * needs to read it as nested.
 */
function convertLists(html: string): string {
  const open: { ordered: boolean; next: number; width: number }[] = []
  return html.replace(/<(\/?)(ul|ol|li)\b([^>]*)>/gi, (_match, closing: string, tag: string, attributes: string) => {
    const name = tag.toLowerCase()
    if (name === 'ul' || name === 'ol') {
      const start = Number(/\bstart=["']?(\d+)/i.exec(attributes)?.[1] ?? 1)
      if (closing) open.pop()
      else open.push({ ordered: name === 'ol', next: start, width: 0 })
      return '\n'
    }
    if (closing) return '\n'
    const list = open.at(-1)
    const marker = list?.ordered ? `${list.next++}. ` : '- '
    const indent = open.slice(0, -1).reduce((sum, outer) => sum + outer.width, 0)
    if (list) list.width = marker.length
    return `${' '.repeat(indent)}${marker}${taskBox(attributes)}`
  })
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

// An older note's to-do at the start of a list item, past the blocks Evernote wraps an item's text in.
const ITEM_TODO_RE = /(<li\b[^>]*)>((?:\s|<(?:div|p|span)\b[^>]*>)*)<en-todo\b([^>]*?)\/?>(?:<\/en-todo>)?/gi

// The language a highlighter names in a class, `language-python` or `lang-js`, for the fence to carry.
const CODE_LANGUAGE_RE = /\b(?:language|lang)-([\w#+-]+)/i

/** A fence longer than any run of backticks in the code, so the code cannot close it early. */
function fenceFor(code: string): string {
  const longest = Math.max(0, ...[...code.matchAll(/`+/g)].map((run) => run[0].length))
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
function markTables(html: string): string {
  return html.replace(/<table\b[^>]*>((?:(?!<table\b)[\s\S])*?)<\/table>/gi, (whole: string, inner: string) => {
    const rows = [...inner.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((row) =>
      [...row[1].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((cell) => cell[1])
    )
    if (Math.max(0, ...rows.map((cells) => cells.length)) < 2 || BLOCK_IN_CELL_RE.test(inner)) return whole
    const caption = /<caption\b[^>]*>([\s\S]*?)<\/caption>/i.exec(inner)?.[1]
    const grid = rows.map((cells) => ROW + cells.map((cell) => cell + CELL_END).join('')).join('')
    return `${caption ? `\n\n${caption}\n\n` : ''}${TABLE_START}${grid}${TABLE_END}`
  })
}

const cellText = (cell: string): string => cell.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|')

/** Each marked table as a markdown table, its first row the header and each cell on one line. */
function writeTables(text: string): string {
  return text.replace(/\u{E010}([^\u{E011}]*)\u{E011}/gu, (_m, grid: string) => {
    const rows = grid.split(ROW).slice(1).map((row) => row.split(CELL_END).slice(0, -1).map(cellText))
    const width = Math.max(...rows.map((cells) => cells.length))
    const line = (cells: string[]): string =>
      `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`
    const rule = line(Array<string>(width).fill('---'))
    return `\n\n${[line(rows[0]), rule, ...rows.slice(1).map(line)].join('\n')}\n\n`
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

// The blocks that stand apart from what is beside them once the rules above have written the rest.
const PARAGRAPH_NAMES = 'p|div|section|article|header|main|figure|figcaption|address|details|summary|dl|dt|dd|caption'
const PARAGRAPH_OPEN_RE = new RegExp(String.raw`<(?:${PARAGRAPH_NAMES})\b[^>]*>`, 'gi')
const PARAGRAPH_CLOSE_RE = new RegExp(String.raw`<\/(?:${PARAGRAPH_NAMES}|h[1-6]|tr|td|th|table)>`, 'gi')
// Where a block opened, kept past its tag so it can stand apart from text before it on its line.
const BLOCK_START = '\u{E014}'
// A line that, up to a block's start, holds no text: only a list item's marker or a table's marks, if anything.
const NO_TEXT_YET_RE = /^[\s\u{E010}-\u{E013}]*(?:(?:[-*+]|\d+\.) (?:\[[ x]\] )?)?$/u

/** Each block's end a paragraph break, and its start marked for `blockStarts`. */
function blockBreaks(html: string): string {
  return html.replace(PARAGRAPH_CLOSE_RE, '\n\n').replace(PARAGRAPH_OPEN_RE, BLOCK_START)
}

/**
 * Each block's start a paragraph break after text on its line, and nothing where its line has no text yet, as on a
 * list item's marker. A block opening after text, as Evernote writes a note's first line before its others, ran
 * into that text (decision 358).
 */
function blockStarts(text: string): string {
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

/**
 * A quote's lines, each behind `>`, its paragraphs and lists read before its tags go: stripped first, "One." and
 * "Two." ran together, and a list lost its bullets (decision 337).
 */
function quoteBlock(inner: string): string {
  const text = blockStarts(blockBreaks(convertLists(inner)).replace(/<[^>]+>/g, ''))
  const lines = text.split('\n').map((line) => line.trimEnd()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
  return `\n\n${lines.split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n')}\n\n`
}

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
const PRE_RE = new RegExp(String.raw`<pre\b([^>]*)>(${PRE_INSIDE})<\/pre>`, 'gi')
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

export interface HtmlToMarkdownOptions {
  /** Rewrite a resolved image or link URL, e.g. to a vault-relative path. */
  rewriteUrl?: (url: string, kind: 'image' | 'link') => string
  /** Evernote's checkbox element, which only the importer sees. */
  evernoteTodos?: boolean
}

// The inline marks markdown writes around their text, trimmed: bold, italics, strikes and links.
const MARK_OPEN_SPACE_RE = /(<(?:b|strong|i|em|s|del|strike|a)\b[^>]*>)(\s+)/gi
const MARK_CLOSE_SPACE_RE = /(\s+)(<\/(?:b|strong|i|em|s|del|strike|a)>)/gi
const EMPTY_MARK_RE = /<(b|strong|i|em|s|del|strike|a)\b[^>]*><\/\1>/gi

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

// A picture written in a link's text and a code span, each passed over whole, or a lone square bracket.
const LINK_TEXT_PART_RE = /!\[(?:\\.|[^\]\\])*\]\([^)]*\)|(`+)[\s\S]*?\1|[[\]]/g

/**
 * A link's text or a picture's description with its square brackets escaped. Wikipedia writes a citation as a link
 * whose text is `[1]`, and `[[1]](...)` read as a link to a note called "1" (decision 354). A picture the link holds
 * keeps its brackets, and so does code, which shows a backslash as written (decision 359).
 */
const escapeBrackets = (text: string): string =>
  text.replace(LINK_TEXT_PART_RE, (part) => (part.length === 1 ? `\\${part}` : part))

export function htmlToMarkdown(html: string, options: HtmlToMarkdownOptions = {}): string {
  const rewrite = options.rewriteUrl ?? ((url: string) => url)

  let out = html
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(BLOCK_JUNK, '')
    .replace(/<head[\s\S]*?<\/head>/gi, '')

  out = markTables(out)

  if (options.evernoteTodos) {
    // A to-do that starts a list item makes the item a task, not a task in a list nested in it (decision 357).
    out = out
      .replace(ITEM_TODO_RE, (_m, item: string, wrappers: string, todo: string) => {
        return `${item} style="--en-checked:${/checked="true"/i.test(todo)}">${wrappers}`
      })
      .replace(/<en-todo[^>]*checked="true"[^>]*\/?>/gi, '- [x] ')
      .replace(/<en-todo[^>]*\/?>/gi, '- [ ] ')
  }

  out = collapseSpaces(edgeSpacesOutside(evernoteCode(out))).replace(EN_CRYPT_RE, encryptedBlock)

  // Fenced code first: everything below would otherwise chew up the markup
  // that happens to be *inside* a code sample. Its entities stay encoded until
  // the end: decoded here, a sample's `&lt;div&gt;` became a tag that the rules
  // below removed (decision 333).
  out = out.replace(PRE_RE, (_m, attributes: string, inner: string) => {
    const code = inner.replace(/<[^>]+>/g, '').trim()
    const codeAttributes = /^\s*<code([^>]*)>/i.exec(inner)?.[1] ?? ''
    const named = CODE_LANGUAGE_RE.exec(attributes) ?? CODE_LANGUAGE_RE.exec(codeAttributes)
    const fence = fenceFor(decodeEntities(code))
    return `\n\n${fence}${named?.[1] ?? ''}\n${code}\n${fence}\n\n`
  })
  out = out.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
    const code = inner.replace(/<[^>]+>/g, '')
    return decodeEntities(code).includes('`') ? `\`\` ${code} \`\`` : `\`${code}\``
  })

  // Attribute-reading rules, before anything strips tags.
  out = out.replace(
    /<img[^>]*?src=["']([^"']+)["'][^>]*?>/gi,
    (match, src: string) => {
      const alt = /alt=["']([^"']*)["']/i.exec(match)?.[1] ?? ''
      return `\n![${escapeBrackets(alt)}](${markdownAddress(rewrite(src.trim(), 'image'))})\n`
    }
  )
  out = out.replace(
    /<a[^>]*?href=["']([^"']+)["'][^>]*?>([\s\S]*?)<\/a>/gi,
    (_m, href: string, label: string) => {
      const text = label.replace(/<[^>]+>/g, '').trim()
      if (!text) return ''
      const address = markdownAddress(rewrite(href.trim(), 'link'))
      // A link whose text is its own URL reads better bare.
      return text === href.trim() ? address : `[${escapeBrackets(text)}](${address})`
    }
  )

  out = out
    .replace(/<hr[^>]*>/gi, '\n\n---\n\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => quoteBlock(inner))

  out = convertLists(out)

  out = out
    .replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, level: string, inner: string) => {
      const text = inner.replace(/<[^>]+>/g, '').trim()
      return text ? `\n\n${'#'.repeat(Number(level))} ${text}\n\n` : '\n'
    })
    .replace(/<(b|strong)[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _tag, inner: string) => {
      const text = inner.replace(/<[^>]+>/g, '').trim()
      return text ? `**${text}**` : ''
    })
    .replace(/<(i|em)[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _tag, inner: string) => {
      const text = inner.replace(/<[^>]+>/g, '').trim()
      return text ? `*${text}*` : ''
    })
    .replace(/<(s|del|strike)[^>]*>([\s\S]*?)<\/\1>/gi, (_m, _tag, inner: string) => {
      const text = inner.replace(/<[^>]+>/g, '').trim()
      return text ? `~~${text}~~` : ''
    })

  // The cells of a table that is no grid of words stand apart, as paragraphs.
  out = writeTables(blockStarts(blockBreaks(out).replace(/<[^>]+>/g, '')))

  return decodeEntities(out)
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/g, ''))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
