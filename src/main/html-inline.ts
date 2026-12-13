/**
 * HTML's inline formatting and links as markdown, the innermost first (PROGRESS.md decision 372). Each mark was read
 * alone and its inside stripped of tags, so `<b>bold <i>both</i></b>` lost its italics and a link's text its bold;
 * underline, superscript and subscript, which Stone shows as `<u>`, `<sup>` and `<sub>`, were dropped.
 */

const NAMES = 'b|strong|i|em|s|del|strike|mark|u|ins|sup|sub'

/** Each element by the mark it is, so `<strong>` inside `<b>` is known for the same. */
const KIND: Record<string, string> = {
  b: 'b', strong: 'b', i: 'i', em: 'i', s: 's', del: 's', strike: 's', mark: 'mark', u: 'u', ins: 'u', sup: 'sup',
  sub: 'sub'
}

// Stone's own tags are written with these in place of `<` and `>` until every other tag has been stripped.
const LT = '\u{E015}'
const GT = '\u{E016}'
const tag = (name: string): [string, string] => [`${LT}${name}${GT}`, `${LT}/${name}${GT}`]

const WRITTEN: Record<string, [string, string]> = {
  b: ['**', '**'], i: ['*', '*'], s: ['~~', '~~'], mark: ['==', '=='], u: tag('u'), sup: tag('sup'), sub: tag('sub')
}

const INLINE_TAG_RE = new RegExp(String.raw`<(\/?)(${NAMES})\b[^>]*>`, 'gi')
// An element with no other mark or link inside it, which is the next to be written.
const NOTHING_INLINE = String.raw`(?:(?!<\/?(?:${NAMES}|a)\b)[\s\S])*?`
const MARK_RE = new RegExp(String.raw`<(${NAMES})\b[^>]*>(${NOTHING_INLINE})<\/\1>`, 'gi')
const LINK_RE = new RegExp(String.raw`<a\b[^>]*?href=["']([^"']+)["'][^>]*>(${NOTHING_INLINE})<\/a>`, 'gi')
// An anchor that only names a place in the page, which reads as its words.
const PLACE_RE = /<a\b(?![^>]*?href=["'][^"']+["'])[^>]*>([\s\S]*?)<\/a>/gi
// A link that runs the page's script, as a menu's or a "Show more" button's does, which goes nowhere outside the
// page and came in as a link Stone could only fail to open (decision 400).
const SCRIPT_LINK_RE = /<a\b[^>]*?\shref=["']\s*javascript:[^>]*>([\s\S]*?)<\/a>/gi

const wordsOf = (inner: string): string => inner.replace(/<[^>]+>/g, '').trim()

// The tags of the blocks a page may put inside a link or a mark, as a list of posts makes each post a card, and the
// characters `html-markdown.ts` leaves where a table of words starts, ends, and starts a row or ends a cell.
const BLOCK_NAMES = [
  'p|div|ul|ol|li|h[1-6]|blockquote|table|thead|tbody|tfoot|tr|td|th|caption',
  'section|article|header|main|figure|figcaption|address|details|summary|dl|dt|dd'
].join('|')
const BLOCK_EDGE_RE = new RegExp(String.raw`(<\/?(?:${BLOCK_NAMES})\b[^>]*>|[\u{E010}-\u{E013}])`, 'iu')

/**
 * What a link or a mark around blocks holds, with the same link or mark in each block, around the words of each;
 * null if it holds no block. Read whole, a card's title ran into its summary as one link's words, the title no
 * longer a heading (decision 399), and a mark's paragraphs ran together, a list or a table in it lost (decision 403).
 */
function intoBlocks(inner: string, open: string, close: string): string | null {
  if (!BLOCK_EDGE_RE.test(inner)) return null
  const parts = inner.split(BLOCK_EDGE_RE)
  return parts.map((part, at) => (at % 2 === 1 || part.trim() === '' ? part : `${open}${part}${close}`)).join('')
}

const QUOTE_TAG_RE = /<(\/?)q\b[^>]*>/gi

/**
 * Each `<q>` as the quote marks a browser draws for it, which its HTML doesn't hold: dropped with the other tags,
 * what was quoted read as the words around it (decision 413). Double marks, and single ones within, as an English
 * page shows them.
 */
function quoteMarks(html: string): string {
  let depth = 0
  return html.replace(QUOTE_TAG_RE, (_tag, closing: string) => {
    if (!closing) return ++depth === 1 ? '“' : '‘'
    if (depth === 0) return ''
    return depth-- === 1 ? '”' : '’'
  })
}

/** The page without a mark inside the same mark, which adds nothing, and would write `****x****`. */
function withoutRepeats(html: string): string {
  const open: { kind: string; repeat: boolean }[] = []
  return html.replace(INLINE_TAG_RE, (written, closing: string, name: string) => {
    const kind = KIND[name.toLowerCase()]
    if (!closing) {
      const repeat = open.some((mark) => mark.kind === kind)
      open.push({ kind, repeat })
      return repeat ? '' : written
    }
    const at = open.map((mark) => mark.kind).lastIndexOf(kind)
    if (at === -1) return written
    return open.splice(at, 1)[0].repeat ? '' : written
  })
}

/**
 * The page's marks and links as markdown, each written around what its inside has become, so marks nest; `link`
 * writes a link from its address and its words. Stone's own tags come out held, for `restoreTags`.
 */
export function inlineMarks(html: string, link: (href: string, words: string) => string): string {
  let out = withoutRepeats(quoteMarks(html.replace(PLACE_RE, '$1').replace(SCRIPT_LINK_RE, '$1')))
  for (let last = ''; out !== last; ) {
    last = out
    out = out
      .replace(LINK_RE, (_m, href: string, inner: string) => {
        return intoBlocks(inner, `<a href="${href}">`, '</a>') ?? link(href, wordsOf(inner))
      })
      .replace(MARK_RE, (_m, name: string, inner: string) => {
        const spread = intoBlocks(inner, `<${name}>`, `</${name}>`)
        if (spread !== null) return spread
        const words = wordsOf(inner)
        const [open, close] = WRITTEN[KIND[name.toLowerCase()]]
        return words ? `${open}${words}${close}` : ''
      })
  }
  return out
}

/** The text with Stone's own tags written out, once nothing else is left to strip. */
export const restoreTags = (text: string): string => text.replaceAll(LT, '<').replaceAll(GT, '>')
