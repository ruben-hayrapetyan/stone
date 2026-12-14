/**
 * HTML's inline formatting and links as markdown, the innermost first (PROGRESS.md decision 372). Each mark was read
 * alone and its inside stripped of tags, so `<b>bold <i>both</i></b>` lost its italics and a link's text its bold;
 * underline, superscript and subscript, which Stone shows as `<u>`, `<sup>` and `<sub>`, were dropped.
 */

import { HELD_STAR, HELD_TILDE, releaseTextMarks } from './text-escapes'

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

// Bold, italics and strikethrough are held as a private character at each end until the note is written, when each
// is markdown's mark where markdown reads it there, and its tag where not (third audit, import 14).
type Held = 'b' | 'i' | 's'
const HELD: Record<Held, [string, string]> = {
  b: ['\u{E020}', '\u{E021}'],
  i: ['\u{E022}', '\u{E023}'],
  s: ['\u{E024}', '\u{E025}']
}
const DELIMITER: Record<Held, string> = { b: '**', i: '*', s: '~~' }

const WRITTEN: Record<string, [string, string]> = {
  ...HELD, mark: ['==', '=='], u: tag('u'), sup: tag('sup'), sub: tag('sub')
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

const BOLD_AROUND_RE = new RegExp(`^${HELD.b[0]}([^${HELD.b[1]}]+)${HELD.b[1]}$`, 'u')

/** A heading's words without a bold around all of them: a heading is bold already, and the bold only says so again. */
export const withoutBoldAround = (words: string): string => words.replace(BOLD_AROUND_RE, '$1')

interface HeldPair {
  kind: Held
  open: number
  close: number
  tag: boolean
}

const pairRe = (kind: Held): RegExp => {
  const [open, close] = HELD[kind]
  return new RegExp(`${open}([^${open}${close}]*)${close}`, 'gu')
}
const HELD_KINDS = Object.keys(HELD) as Held[]
const ANY_HELD_RE = /[\u{E020}-\u{E025}]/gu
// A page's `*` or `~` beside a written mark of the same character lengthens the mark, and the parser reads no markup
// in `*****` for the page's character to be escaped by; escaped, it is punctuation beside the mark, as it was read.
const BESIDE_MARK_RE = new RegExp(String.raw`(?<=\*)${HELD_STAR}|${HELD_STAR}(?=\*)|(?<=~)${HELD_TILDE}|${HELD_TILDE}(?=~)`, 'gu')
const SPACE_RE = /^\s?$/u
const PUNCTUATION_RE = /[\p{P}\p{S}]/u

/**
 * The held marks of a note written out: each pair as markdown's mark where the editor's parser, as CommonMark, opens
 * and closes it, and as its tag where not. `guide**(important)**first` showed its asterisks and no bold, since `**`
 * opens before punctuation only after a space or punctuation; Chinese and Japanese, written without spaces, lost most
 * of their bold so (third audit, import 14). The outer pair is decided first, since its tag is punctuation beside
 * the inner pair's marks.
 */
export function writeMarks(text: string): string {
  const pairs = HELD_KINDS.flatMap((kind) =>
    [...text.matchAll(pairRe(kind))].map(({ index, 0: whole }) => ({
      kind,
      open: index,
      close: index + whole.length - 1,
      tag: false
    }))
  ).sort((a, b) => a.open - b.open)
  const ends = new Map<number, HeldPair>(pairs.flatMap((pair) => [[pair.open, pair] as const, [pair.close, pair] as const]))
  for (let changed = true; changed; ) {
    changed = false
    for (const pair of pairs.filter((pair) => !pair.tag)) {
      if (readAsMarks(text, pair, ends)) continue
      pair.tag = changed = true
    }
  }
  let written = text
  for (const kind of HELD_KINDS) {
    const kindPairs = pairs.filter((pair) => pair.kind === kind)
    written = written.replace(pairRe(kind), (_m, inner: string) => {
      const [open, close] = kindPairs.shift()!.tag ? [`<${kind}>`, `</${kind}>`] : [DELIMITER[kind], DELIMITER[kind]]
      return `${open}${inner}${close}`
    })
  }
  return written.replace(ANY_HELD_RE, '').replace(BESIDE_MARK_RE, (char) => `\\${releaseTextMarks(char)}`)
}

interface Run {
  opens: boolean
  closes: boolean
  // Whether one of its marks ends a pair and another starts one.
  mixed: boolean
}

/** The run of marks the held mark at `at` is written in, as CommonMark reads it from the characters either side. */
function runAt(text: string, at: number, ends: Map<number, HeldPair>): Run {
  const mark = DELIMITER[ends.get(at)!.kind][0]
  const inRun = (index: number): boolean => {
    const pair = ends.get(index)
    return pair !== undefined && !pair.tag && DELIMITER[pair.kind][0] === mark
  }
  let start = at
  while (inRun(start - 1)) start--
  let stop = at + 1
  while (inRun(stop)) stop++
  // Any other mark beside the run is written as punctuation: `*`, `~`, or a tag's `<` or `>`. A character of the page's
  // that markdown could read is punctuation too, written as itself or after a backslash.
  const beside = (index: number): string => (ends.has(index) ? '*' : releaseTextMarks(text[index] ?? ''))
  const [before, after] = [beside(start - 1), beside(stop)]
  const [spaceBefore, spaceAfter] = [SPACE_RE.test(before), SPACE_RE.test(after)]
  const [markBefore, markAfter] = [PUNCTUATION_RE.test(before), PUNCTUATION_RE.test(after)]
  const marks = [...Array(stop - start).keys()].map((offset) => start + offset)
  const opening = marks.filter((index) => ends.get(index)!.open === index)
  return {
    opens: !spaceAfter && (!markAfter || spaceBefore || markBefore),
    closes: !spaceBefore && (!markBefore || spaceAfter || markAfter),
    mixed: opening.length > 0 && opening.length < marks.length
  }
}

/**
 * Whether markdown reads a held pair as its mark: its first end opens and its last closes, and neither is in a run
 * that ends one pair and starts another, which markdown reads as one closing as far as it can, and `~~~~` as none.
 * Any other run holds one bold and one italics at most, so a pair's two runs come to 2, 4 or 5 characters, or 3 and
 * 3, and CommonMark's rule of three, which parts runs coming to a multiple of three, never parts them.
 */
function readAsMarks(text: string, pair: HeldPair, ends: Map<number, HeldPair>): boolean {
  const [open, close] = [runAt(text, pair.open, ends), runAt(text, pair.close, ends)]
  return open.opens && close.closes && !open.mixed && !close.mixed
}
