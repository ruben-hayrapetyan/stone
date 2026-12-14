/**
 * What a page does not show, taken out of its HTML before the rest is read (PROGRESS.md decision 386). The clipper
 * takes a page's article as it stands, hidden parts and all, so a notice marked `hidden` or a `<template>` came in
 * as words. Read in one pass from the left, as a browser reads: a comment, and the text of a script or a style,
 * holds no tags, so a comment opener in a script's string is none, and an element ends at its own close, past
 * any others of its kind it holds.
 */

/** Elements whose text is never read as tags; each ends at the first close of its name, and none is shown. */
const RAW_TEXT = new Set(['script', 'style', 'noscript', 'textarea', 'title'])

/** The parts of a page around what it says, and the parts that hold no words worth keeping. */
const FURNITURE = new Set(['head', 'svg', 'iframe', 'form', 'nav', 'footer', 'aside', 'template'])

/**
 * What only a page itself holds. A form holding one wraps the page, as ASP.NET's older pages do, and is no search box
 * or signup: dropped, it took the whole page with it, and the clip came in empty (decision 394).
 */
const PAGE_PARTS = new Set(['h1', 'article', 'main'])

/** Elements that never hold anything, so a hidden one is its tag alone. */
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'wbr'])

// A declaration or processing instruction (`<?xml …?>`) and a doctype show nothing, and end at the first `>`, as a
// browser reads them: Evernote writes both inside every note, and the declaration came in as each note's first line
// (third audit, import 1).
const TOKEN_RE = /<!--|<\?[^>]*>|<!doctype[^>]*>|<(\/?)([a-z][a-z0-9-]*)([^>]*)>/gi
const ATTRIBUTE_RE = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g
const NO_DISPLAY_RE = /(?:^|;)\s*display\s*:\s*none\s*(?:!important\s*)?(?:;|$)/i

interface Token {
  start: number
  end: number
  /** A tag's name in lower case; empty for a comment, a declaration or a doctype. */
  name: string
  closing: boolean
  attributes: string
}

/** Where the text from `from` stops at the first `close`, past it; or the end, as a browser reads one left open. */
function pastClose(html: string, close: RegExp, from: number): number {
  close.lastIndex = from
  const found = close.exec(html)
  return found ? close.lastIndex : html.length
}

/** The page's comments and tags in order, a raw-text element's text taken into its opening token. */
function tokens(html: string): Token[] {
  const found: Token[] = []
  const scan = new RegExp(TOKEN_RE.source, 'gi')
  for (let match = scan.exec(html); match; match = scan.exec(html)) {
    const [whole, slash, name = '', attributes = ''] = match
    const closing = slash === '/'
    const token = { start: match.index, end: scan.lastIndex, name: name.toLowerCase(), closing, attributes }
    if (whole === '<!--') token.end = pastClose(html, /-->/g, token.end)
    else if (!token.closing && RAW_TEXT.has(token.name)) {
      token.end = pastClose(html, new RegExp(`</${token.name}[\\s>]`, 'gi'), token.end)
    }
    scan.lastIndex = token.end
    found.push(token)
  }
  return found
}

function attributesOf(text: string): Map<string, string> {
  const found = new Map<string, string>()
  for (const [, name, double, single, bare] of text.matchAll(ATTRIBUTE_RE)) {
    found.set(name.toLowerCase(), double ?? single ?? bare ?? '')
  }
  return found
}

// KaTeX's drawing of an equation, which it also writes as MathML naming its TeX: kept, an equation came in twice
// over (decision 398). MathJax 2's drawing, and its preview, beside the script holding the TeX (decision 404).
const DRAWN_MATHS_RE = /(?:^|\s)(?:katex-html|MathJax_Preview)(?:\s|$)/
const MATHJAX_FRAME_RE = /^MathJax-Element-\d+-Frame$/
// A wiki's `[edit]` beside each section's heading, the site's control and not what the page says: Wikipedia now puts
// it beside the heading, where decision 506 does not look, and a clip had one under every heading (decision 602).
const SITE_CONTROL_RE = /(?:^|\s)mw-editsection(?:\s|$)/

/** Whether a browser shows nothing of what a token opens, or shows only what the page also writes as text. */
function unseen({ name, closing, attributes }: Token): boolean {
  if (closing) return false
  if (name === '' || RAW_TEXT.has(name) || FURNITURE.has(name)) return true
  const found = attributesOf(attributes)
  const classes = found.get('class') ?? ''
  if (DRAWN_MATHS_RE.test(classes) || SITE_CONTROL_RE.test(classes) || MATHJAX_FRAME_RE.test(found.get('id') ?? '')) {
    return true
  }
  const hidden = found.get('hidden')
  // Folded text that a search opens, as Wikipedia folds a section on a phone, is part of the page.
  if (hidden !== undefined && hidden.toLowerCase() !== 'until-found') return true
  if (name === 'dialog' && !found.has('open')) return true
  return NO_DISPLAY_RE.test(found.get('style') ?? '')
}

/**
 * The index of the token that closes the one at `at`, counting others of its name it holds. One that holds
 * nothing, or never closes, is its own end, so that no more than the tag is taken.
 */
function closingIndex(all: Token[], at: number): number {
  const { name, attributes } = all[at]
  if (name === '' || RAW_TEXT.has(name) || VOID.has(name) || attributes.trimEnd().endsWith('/')) return at
  let depth = 0
  for (let index = at; index < all.length; index++) {
    if (all[index].name !== name) continue
    depth += all[index].closing ? -1 : 1
    if (depth === 0) return index
  }
  return at
}

function wrapsPage(all: Token[], at: number, last: number): boolean {
  return all[at].name === 'form' && all.slice(at + 1, last).some((token) => PAGE_PARTS.has(token.name))
}

export function withoutUnseen(html: string): string {
  const all = tokens(html)
  let out = ''
  let copied = 0
  for (let index = 0; index < all.length; index++) {
    if (!unseen(all[index])) continue
    const last = closingIndex(all, index)
    if (wrapsPage(all, index, last)) continue
    out += html.slice(copied, all[index].start)
    copied = all[last].end
    index = last
  }
  return out + html.slice(copied)
}
