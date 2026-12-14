/**
 * A page's text kept as it reads where markdown would read it as markup (PROGRESS.md decision 507). Its words came in
 * as written, so `*not bold*` on a page turned to italics in the note, `1. ` at a paragraph's start to a list, and
 * `[[x]]` to a link. Each of the text's markdown characters is held as a stand-in while the page's own markup is
 * written around it; at the end a backslash goes before one only where the parser Stone's editor reads with, or
 * Stone's own syntax, would read it as markup, so the rest come in without one.
 */

import { GFM, Subscript, Superscript, parser as commonMark } from '@lezer/markdown'
import { inlineMathPattern } from '@shared/inline-math'
import { TAG_NAME } from '@shared/note-tags'
import { decodeEntities } from './html-entities'

// The characters markdown can read as markup, each held as the private character at its place after HELD_FIRST.
// A table's `|` is escaped where its cell is written.
const MARKS = '\\`*_~^=%$#[]()<>&+-.'
const HELD_FIRST = 0xe100
const HELD_LAST = HELD_FIRST + MARKS.length - 1
const HELD_RE = new RegExp(`[${String.fromCharCode(HELD_FIRST)}-${String.fromCharCode(HELD_LAST)}]`, 'g')

const held = (char: string): string => String.fromCharCode(HELD_FIRST + MARKS.indexOf(char))

/** The square brackets of a page's text, as held, which a link's text escapes as its own (decisions 354, 359). */
export const HELD_BRACKETS = held('[') + held(']')

/** A page's `*` and `~`, as held, which a written mark of the same character escapes beside it. */
export const HELD_STAR = held('*')
export const HELD_TILDE = held('~')

/** The text with its held characters written as themselves. */
export const releaseTextMarks = (text: string): string =>
  text.replace(HELD_RE, (char) => MARKS[char.charCodeAt(0) - HELD_FIRST])

const TOKEN_RE = /<!--[\s\S]*?-->|<\/?[a-z][a-z0-9-]*\b[^>]*>|<![^>]*>|[^<]+|</gi
const ENTITY = '&(?:#\\d+|#x[0-9a-f]+|[a-z][a-z0-9]*);'
const TEXT_MARK_RE = new RegExp(`${ENTITY}|[${MARKS.replace(/[\\\]^-]/g, '\\$&')}]`, 'gi')
// The opening of an element whose text is code, maths, a cipher or a script, never markdown, Evernote's code block
// among them. Tested alone on each tag outside one, as a long table's tags are many.
const RAW_OPEN_RE = /^<(pre|code|math|en-crypt|script|style|textarea|xmp)\b|^<(div)\b[^>]*-en-codeblock\s*:\s*true/i

/** Text's markdown characters held, those an entity names among them. */
function holdText(text: string): string {
  return text.replace(TEXT_MARK_RE, (found) => {
    const char = found.length === 1 ? found : decodeEntities(found)
    return MARKS.includes(char) ? held(char) : found
  })
}

/** The page with its text's markdown characters held, outside code, maths and ciphers, and none in its tags. */
export function holdTextMarks(html: string): string {
  let raw: { name: string; depth: number } | null = null
  return html.replace(TOKEN_RE, (token) => {
    if (token[0] !== '<' || token.length === 1) return raw ? token : holdText(token)
    if (!raw) {
      const opened = RAW_OPEN_RE.exec(token)
      if (opened) raw = { name: (opened[1] ?? opened[2]).toLowerCase(), depth: 1 }
      return token
    }
    const tag = /^<(\/?)([a-z][a-z0-9-]*)/i.exec(token)
    if (tag?.[2].toLowerCase() === raw.name && !token.endsWith('/>')) raw.depth += tag[1] ? -1 : 1
    if (raw.depth === 0) raw = null
    return token
  })
}

const markdown = commonMark.configure([GFM, Subscript, Superscript])

// Marks whose every character is markup, and marks or blocks a backslash before their first character undoes.
const WHOLE_MARKS = new Set(['EmphasisMark', 'StrikethroughMark', 'SubscriptMark', 'SuperscriptMark'])
const OPENED = new Set([
  'HeaderMark', 'QuoteMark', 'HorizontalRule', 'TaskMarker', 'LinkReference', 'HardBreak', 'Entity',
  'HTMLTag', 'HTMLBlock', 'CommentBlock', 'Comment', 'ProcessingInstruction', 'ProcessingInstructionBlock', 'Autolink'
])

/** The first of the page's own characters, at the places `held` lists in order, from `from` to `to`; -1 for none. */
function firstHeld(held: number[], from: number, to: number): number {
  let low = 0
  let high = held.length
  while (low < high) {
    const middle = (low + high) >> 1
    if (held[middle] < from) low = middle + 1
    else high = middle
  }
  return low < held.length && held[low] < to ? held[low] : -1
}

/** Where a backslash would undo each piece of markup the parser finds, a character of the page's own or not. */
function markupAt(text: string, held: number[]): number[] {
  const at: number[] = []
  markdown.parse(text).iterate({
    enter: ({ name, from, to, node }) => {
      const inlineCode = name === 'CodeMark' && node.parent?.name === 'InlineCode'
      if (WHOLE_MARKS.has(name) || inlineCode) for (let i = from; i < to; i++) at.push(i)
      else if (OPENED.has(name) || name === 'CodeMark') at.push(from)
      else if (name === 'ListMark') at.push(/\d/.test(text[from]) ? to - 1 : from)
      // A table's `|` is never held: a row of the page's own dashes is what makes its text a table.
      else if (name === 'TableDelimiter') at.push(firstHeld(held, from, to))
      else if (name === 'Link' || name === 'Image') {
        // Only a link with its address leads anywhere: a note holds no definitions, the page's own escaped.
        const marks = node.getChildren('LinkMark')
        const address = marks.find((mark) => text[mark.from] === '(')
        if (address) at.push(text.indexOf('[', marks[0].from), address.from)
      }
    }
  })
  return at
}

/** Stone's own syntax, which the parser doesn't know, and the characters a backslash before would undo it at. */
const STONE_SYNTAX: [RegExp, (found: RegExpExecArray) => number[]][] = [
  // A link by name, a highlight and a comment are found wherever their two characters stand, so the second is held.
  [/\[\[[^\]\n]+\]\]/g, ({ index }) => [index + 1, index]],
  [/==(?=\S)[^\n]*?\S==/g, ({ index }) => [index + 1, index]],
  [/%%[^\n]*?%%/g, ({ index }) => [index + 1, index]],
  [/^[ \t]*%%[ \t]*$/gm, (found) => [found.index + found[0].indexOf('%') + 1]],
  [inlineMathPattern(), (found) => [found.index, found.index + found[0].length - 1]],
  [/\[\^[^\]\n]+\]/g, ({ index }) => [index + 1]],
  [new RegExp(String.raw`(?:^|\s)#${TAG_NAME}`, 'gmu'), (found) => [found.index + found[0].indexOf('#')]],
  [/\s\^[A-Za-z0-9-]+[ \t]*$/gm, (found) => [found.index + found[0].indexOf('^')]],
  [/^(?:[ \t]*>[ \t]?)+\[!/gm, (found) => [found.index + found[0].length - 2]]
]

/**
 * Each backslash before punctuation, which would escape it and not show. Found by the text alone: of three
 * backslashes before a `*`, the parser finds only the escapes the first and the third start.
 */
function backslashesAt(text: string): number[] {
  return [...text.matchAll(/\\(?=[!-/:-@[-`{-~])/g)].map(({ index }) => index)
}

function stoneSyntaxAt(text: string, page: Set<number>): number[] {
  return STONE_SYNTAX.flatMap(([syntax, places]) =>
    [...text.matchAll(syntax)].map((found) => places(found).find((at) => page.has(at)) ?? -1)
  )
}

// Each backslash can let what it undid be read another way, `**a**` as `*a*`, so the markup is looked for again;
// each look escapes at least one character, and a page's text ends well short of this many.
const MOST_LOOKS = 12

/**
 * The markdown with its held characters written out, a backslash before each that would otherwise be markup. The
 * markdown's own characters, which the page's markup became, are never escaped.
 */
export function escapeTextMarks(heldMarkdown: string): string {
  // Most pages hold none, and reading a long one through the parser for nothing took as long as converting it.
  if (heldMarkdown.search(HELD_RE) < 0) return heldMarkdown
  let text = releaseTextMarks(heldMarkdown)
  // Where the page's own characters stand, in order, kept as places rather than a flag for every character: a long
  // note's flags, copied and looked through each time, took longer than the rest of its conversion.
  let held = [...heldMarkdown.matchAll(HELD_RE)].map(({ index }) => index)
  for (let look = 0; look < MOST_LOOKS; look++) {
    const page = new Set(held)
    // A character with a backslash put before it already is escaped, and is not looked at again.
    const escaped = (at: number): boolean => text[at - 1] === '\\' && !page.has(at - 1)
    const found = [...markupAt(text, held), ...stoneSyntaxAt(text, page), ...backslashesAt(text)]
    const places = [...new Set(found.filter((at) => page.has(at) && !escaped(at)))].sort((a, b) => a - b)
    if (places.length === 0) break
    text = withBackslashes(text, places)
    held = movedPast(held, places)
  }
  return text
}

/** The text with a backslash before each of `places`, in order, put in together: one at a time took seconds. */
function withBackslashes(text: string, places: number[]): string {
  const parts: string[] = []
  let copied = 0
  for (const at of places) {
    parts.push(text.slice(copied, at), '\\')
    copied = at
  }
  parts.push(text.slice(copied))
  return parts.join('')
}

/** Where the page's characters at `held` stand once a backslash is before each of `places`; both in order. */
function movedPast(held: number[], places: number[]): number[] {
  let before = 0
  return held.map((at) => {
    while (before < places.length && places[before] <= at) before++
    return at + before
  })
}
