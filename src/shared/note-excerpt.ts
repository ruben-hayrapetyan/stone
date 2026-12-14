/**
 * The line of plain text the palette shows under a note's name.
 *
 * Most notes begin with `# Their name`, so the excerpt began with the name the
 * row had just shown. A first heading that only repeats the name is left out,
 * here and in the editor, by the same rule.
 */

import {
  codeSpanText,
  frontmatterBlock,
  inlineCodePattern,
  proseLines,
  putEscapesBack,
  setEscapesAside,
  withoutAsides
} from './visible-text'
import { headingWords, UNDERSCORE_EMPHASIS } from './without-formatting'
import { headingText } from './sections'
import { setextAsAtx } from './setext'
import { isAngleAddress } from './autolink'

// The markup the editor hides and the excerpt showed as text (decision 382): a rule, the tags Stone writes for
// underline, raised and lowered text and colour, and for bold, italics and strikethrough where markdown's marks would
// not be read (third audit, import 14), and an address's angle brackets.
const RULE_LINE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/gm
const STONE_TAGS = new RegExp(
  [
    String.raw`<(u|sup|sub|b|i|s)>([\s\S]*?)<\/\1>`,
    String.raw`<span style="color:[^"]*">([\s\S]*?)<\/span>`,
    String.raw`<mark style="background:[^"]*">([\s\S]*?)<\/mark>`
  ].join('|'),
  'gi'
)
const ANGLED = /<([^<>\s]+)>/g

const HEADING = /^ {0,3}#[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/

const plainWords = (text: string): string => text.trim().replace(/\s+/g, ' ').toLocaleLowerCase()

/**
 * Whether a heading's words are the note's name, whatever the case and spacing. Its asides are cut first, as the
 * note shows it: "# Plan %%draft%%" reads "Plan", and it was printed under the title "Plan" a second time
 * (decision 250). A heading in other marks, "# **Plan**", says something else, and the editor shows it (decision 32).
 */
export function headingNamesNote(heading: string, name: string): boolean {
  const words = plainWords(withoutAsides(heading))
  return words !== '' && words === plainWords(name)
}

/**
 * Whether a heading is the one a note's title was taken from, whose words as the note shows them are the title.
 * The index names a note "Launch plan" for "# **Launch** plan" (decision 259), and an export that prints the title
 * would print that heading under it again.
 */
function headingGivesTitle(heading: string, title: string): boolean {
  const words = plainWords(headingWords(withoutAsides(heading)))
  return words !== '' && words === plainWords(title)
}

function fileName(relPath: string): string {
  return relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.md$/i, '')
}

function withoutHeadingNaming(text: string, name: string, says = headingNamesNote): string {
  const lines = text.split('\n')
  const headingLines = setextAsAtx(lines)
  let first = 0
  while (first < lines.length && lines[first].trim() === '') first++
  const heading = HEADING.exec(headingLines[first] ?? '')
  if (!heading || !says(heading[1], name)) return text
  // A setext heading goes with the rest of its words and its underline, which the rewrite left blank (decision 490).
  let next = first + 1
  while (next < lines.length && headingLines[next] === '' && lines[next] !== '') next++
  return lines.slice(next).join('\n')
}


/**
 * A note's markdown without a first heading that only says its title, for an export that prints the title
 * above the note: most notes begin with `# Their name`, and the page printed it twice (decision 208).
 */
export function withoutTitleHeading(markdown: string, title: string): string {
  const frontmatter = frontmatterBlock(markdown)
  return frontmatter + withoutHeadingNaming(markdown.slice(frontmatter.length), title, headingGivesTitle)
}

const HELD_CODE = /\u0000(\d+)\u0000/g

/**
 * Up to 220 characters of a note's text, without its markdown, frontmatter, code blocks, comments or repeated
 * title. Markup is taken off only where it is markup: every `*`, `_`, backtick and `>` went, so "x > 3" and
 * "my_var" came out changed, and a comment's words showed as text (decision 180).
 *
 * Code is read first, as the note reads it (decision 242): code blocks by the fence rule, and code spans held
 * aside until the comments and markup are gone. A `%%` inside a code span had opened a comment that hid the rest
 * of the note, and a `~~~` block printed its code.
 */
export function noteExcerpt(note: string, relPath: string): string {
  const text = withoutHeadingNaming(note.slice(frontmatterBlock(note).length), fileName(relPath))
  const lines = setextAsAtx(text.replaceAll('\u0000', '').split('\n'))
  const prose = proseLines(lines)
  const code: string[] = []
  const hold = (span: string, ticks: string): string => `\u0000${code.push(codeSpanText(span, ticks)) - 1}\u0000`
  const marks: string[] = []
  const prosePart = lines.filter((_, n) => prose[n]).join('\n').replace(inlineCodePattern(), hold)
  const unmarked = setEscapesAside(prosePart, marks)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/%%.*?%%/g, '')
    .replace(RULE_LINE, '')
    .replace(STONE_TAGS, (_m, _tag, marked?: string, inked?: string, washed = '') => marked ?? inked ?? washed)
    .replace(ANGLED, (whole, inside: string) => (isAngleAddress(inside) ? inside : whole))
    .replace(/^ {0,3}#{1,6}[ \t]+(.*)$/gm, (_, rest: string) => headingText(rest))
    .replace(/^ {0,3}#{1,6}\s+/gm, '')
    .replace(/^[ \t]*(?:>[ \t]?)+/gm, '')
    .replace(/(\*\*|~~|==)(?=\S)(.*?\S)\1/g, '$2')
    .replace(/\*(?=\S)(.*?\S)\*/g, '$1')
    .replace(UNDERSCORE_EMPHASIS, '$2')
    .replace(/!?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, alias: string | undefined) => alias || target)
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    // A numbered task's number and box too, as the index reads it a task (decision 382).
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX/-]\](?:[ \t]+|$)/gm, '')
  const cleaned = putEscapesBack(unmarked, marks, (mark) => mark)
    .replace(HELD_CODE, (_, n: string) => code[Number(n)])
    .replace(/\s+/g, ' ')
    .trim()
  return cleaned.slice(0, 220)
}
