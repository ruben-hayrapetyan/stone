/**
 * Naming a part of a note, and cutting it out.
 *
 * `[[Note#Heading]]` and `[[Note#^block-id]]` have always resolved to a *line*
 * — that is all a link needs, because scrolling there is the whole job. An
 * embed needs more: `![[Note#Heading]]` promises the section and nothing else,
 * and handing back the whole page instead is not a smaller version of that
 * promise, it is a different one.
 *
 * So the slicing lives here, in shared, because three callers need identical
 * answers: the editor's embed widget, the exporter that inlines embeds into a
 * PDF, and main's link resolver. A section that reads one way on screen and
 * another on paper is the drift keeping one copy prevents.
 */

import { blankHtmlComments, frontmatterLines, proseLines, withoutAsides } from './visible-text'
import { setextAsAtx } from './setext'
import { headingWords } from './without-formatting'

export interface Target {
  /** The note, without any fragment. */
  name: string
  /** `#Heading`, or `#A#B` for a subheading, as written. Null when absent. */
  heading: string | null
  /** `^block-id`, without the caret. */
  block: string | null
}

/**
 * `^block-id` at the end of a line — the anchor, not prose. A space or the line's start comes before it, as the index
 * reads it, so "E = mc^2" is text; any caret had counted, and an embedded block printed "E = mc" (decision 263).
 */
const BLOCK_ID_RE = /(?:^|\s+)\^([A-Za-z0-9-]+)\s*$/
const HEADING_RE = /^ {0,3}(#{1,6})\s+(.*)$/

/**
 * A heading line's words, after its opening hashes. CommonMark lets the line end in hashes too, `## Steps ##`, as
 * marks closing it rather than words, and the editor hides them; every other reader kept them, so the note was
 * titled "Plan ##" and a link to its "Steps" found nothing (decision 289). Only hashes after a space close the line,
 * so "C#" keeps its own.
 */
export function headingText(rest: string): string {
  const words = rest.trim()
  const closing = /(?:^|[ \t])#+$/.exec(words)
  return closing ? words.slice(0, closing.index).trim() : words
}

/**
 * The note a wikilink names, as a pattern's source: everything up to `#`, `^`, `|` or `]`. A backslash before the
 * pipe escapes it, as a link in a table is written so the pipe does not end the cell: `[[Plan\|the plan]]` names
 * Plan, as the table shows it. Read with the backslash, it named "Plan\", which no note is (decision 262).
 */
export const LINK_NAME = String.raw`(?:[^\]|#^\\]|\\(?!\|))+`

/**
 * What follows a wikilink's name up to its `]`: a heading, a block, a label or an escaped pipe, so it begins with what
 * a name cannot hold. Read as anything but `]`, it could take `[` as the name could, and a line holding a long run
 * of `[` was split between the two every way from every start: 6,000 took over a minute (decision 325).
 */
export const LINK_REST = String.raw`(?:[|#^]|\\\|)[^\]]*`

/** A wikilink's inside without its label: what comes before `|`, or before `\|` in a table (decision 262). */
export function linkTarget(inner: string): string {
  return inner.split(/\\?\|/)[0]
}

/** Split `Note#Heading#Sub^block` into its three parts. */
export function splitTarget(target: string): Target {
  const block = /\^([A-Za-z0-9-]+)\s*$/.exec(target)
  const withoutBlock = block ? target.slice(0, block.index) : target
  const hash = withoutBlock.indexOf('#')
  return {
    name: (hash === -1 ? withoutBlock : withoutBlock.slice(0, hash)).trim(),
    heading: hash === -1 ? null : withoutBlock.slice(hash + 1).trim() || null,
    block: block ? block[1] : null
  }
}

/**
 * The target of a link written in the note at `notePath`. `[[#Heading]]` and `[[^block]]` name no note, so they
 * point into the one they are written in; given its name, they are followed and previewed like any other link.
 * Without it, clicking one did nothing and its card waited for good (decision 255).
 */
export function targetFrom(target: string, notePath: string): string {
  return splitTarget(target).name ? target : notePath.replace(/\.md$/i, '') + target
}

/** True when a target names part of a note rather than the whole of it. */
export function isSectionTarget(target: string): boolean {
  const parts = splitTarget(target)
  return parts.heading !== null || parts.block !== null
}

/**
 * Heading text as a link compares it: markup off, trailing anchors off, any case.
 *
 * `## The **plan** ^plan` and `[[Note#The plan]]` have to meet somewhere, and
 * the only fair place is the words themselves. Problems, embeds and following a
 * link all compare with this, so a link one of them accepts the others find
 * (decision 253). The words are the Outline's: a link in the heading reads as
 * its words and an escape as its mark, so `[[Note#Meeting with John]]` finds
 * `## Meeting with [[John]]` (decision 304).
 */
export function headingKey(raw: string): string {
  return (
    headingWords(raw.replace(BLOCK_ID_RE, ''))
      .replace(/[*_`~]/g, '')
      // A link cannot hold these, so Obsidian writes `## C# notes` as `[[Note#C notes]]`, each a space (decision 482).
      .replace(/[#:|^]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase()
  )
}

/** A heading's slug as GitHub and VS Code write it: its words in lower case, a space a dash, other marks dropped. */
const slugOf = (words: string): string => words.toLowerCase().replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-')

/** Each heading's slug; a repeat takes `-1`, `-2`, as GitHub numbers them, so a link can name the second "Notes". */
export function headingSlugs(texts: string[]): string[] {
  const taken = new Set<string>()
  return texts.map((text) => {
    const base = slugOf(headingWords(text))
    let slug = base
    for (let n = 1; taken.has(slug); n++) slug = `${base}-${n}`
    taken.add(slug)
    return slug
  })
}

interface NamedHeading {
  key: string
  slug: string
}

/**
 * The heading a link's fragment names: the first it names by its words, or else the one it names by its slug, as
 * `#meeting-with-john` names "Meeting with John" in a link written for GitHub or VS Code (decision 367).
 */
function namedBy<T extends NamedHeading>(headings: T[], wanted: string): T | undefined {
  const key = headingKey(wanted)
  const slug = wanted.trim().toLowerCase()
  return headings.find((h) => h.key === key) ?? (slug ? headings.find((h) => h.slug === slug) : undefined)
}

/** Which of a note's headings, each its text after the `#`s, a link's fragment names; -1 when none does. */
export function headingIndex(texts: string[], wanted: string): number {
  const slugs = headingSlugs(texts)
  const headings = texts.map((text, i) => ({ key: headingKey(text), slug: slugs[i] }))
  const hit = namedBy(headings, wanted)
  return hit ? headings.indexOf(hit) : -1
}

interface HeadingLine extends NamedHeading {
  index: number
  level: number
}

/**
 * The headings the index lists. A `# comment` inside a code block, a `%%` comment or the frontmatter is not a
 * heading, and treating one as a section boundary would cut an embed off in the middle; a heading's asides are cut,
 * so `[[Note#Plan]]` finds "# Plan %%draft%%", as the index and Problems do (decision 251).
 */
function headingsOf(lines: string[]): HeadingLine[] {
  const prose = proseLines(lines)
  const firstBodyLine = frontmatterLines(lines.join('\n'))
  // A heading in an HTML comment is no heading (decision 486); a setext heading is one (decision 490).
  const found = setextAsAtx(blankHtmlComments(lines)).flatMap((line, index) => {
    const heading = index >= firstBodyLine && prose[index] ? HEADING_RE.exec(withoutAsides(line)) : null
    return heading ? [{ index, level: heading[1].length, text: headingText(heading[2]) }] : []
  })
  const slugs = headingSlugs(found.map((h) => h.text))
  return found.map(({ index, level, text }, i) => ({ index, level, key: headingKey(text), slug: slugs[i] }))
}

/**
 * The lines under a heading: the heading itself, then everything down to the
 * next heading at the same level or above it.
 */
function headingSection(lines: string[], path: string[]): string[] | null {
  const headings = headingsOf(lines)

  let from = 0
  let searchFrom = 0
  let bound = lines.length
  let level = 0

  for (const step of path) {
    const hit = namedBy(headings.filter((h) => h.index >= searchFrom && h.index < bound), step)
    if (!hit) return null

    from = hit.index
    level = hit.level
    searchFrom = hit.index + 1

    const next = headings.find((h) => h.index > hit.index && h.level <= hit.level)
    bound = next ? next.index : lines.length
  }

  if (level === 0) return null
  return lines.slice(from, bound)
}

/**
 * The block an `^id` marks.
 *
 * The id sits at the end of the block it names, which is either the last line
 * of a paragraph or a line of its own after one — so the block is found by
 * walking back from the id to the nearest blank line or heading. A list item
 * keeps the run of items it belongs to, because half a list is not a block
 * anybody meant to point at.
 */
function blockSection(lines: string[], id: string): string[] | null {
  const at = lines.findIndex((line) => BLOCK_ID_RE.exec(line)?.[1] === id)
  if (at === -1) return null

  // An id alone on its line labels the block above it rather than itself.
  const onOwnLine = lines[at].replace(BLOCK_ID_RE, '').trim() === ''
  let last = onOwnLine ? at - 1 : at
  while (last > 0 && !lines[last].trim()) last--
  if (last < 0) return null

  let first = last
  while (first > 0) {
    const above = lines[first - 1]
    if (!above.trim() || HEADING_RE.test(above)) break
    first--
  }

  return lines.slice(first, last + 1).map((line) => line.replace(BLOCK_ID_RE, ''))
}

/**
 * The part of `markdown` a fragment names, or null when nothing answers to it.
 *
 * Null rather than the whole note on purpose: an embed that quietly widens to
 * the entire page when a heading is renamed is a silent wrong answer, and the
 * widget that shows this can say so instead.
 */
export function sliceSection(
  markdown: string,
  heading: string | null,
  block: string | null
): string | null {
  if (!heading && !block) return markdown

  const lines = markdown.split(/\r?\n/)
  const found = block
    ? blockSection(lines, block)
    : headingSection(lines, heading!.split('#').filter((part) => part.trim()))
  if (!found) return null

  // Trailing blank lines belong to the gap before the next section, not here.
  let end = found.length
  while (end > 0 && !found[end - 1].trim()) end--
  return found.slice(0, end).join('\n')
}

/**
 * Where a wikilink's label, `Target#Second section`, breaks between its note and its parts, and what each `#` shows
 * as: ` › `, as the link's card and the export say, or nothing for a `#` that names nothing before or after it, so
 * `#Heading`, a part of the note the link is in, reads as the heading. The editor showed the `#` (decision 597).
 */
export function linkPartBreaks(label: string): { at: number; shown: string }[] {
  const breaks: { at: number; shown: string }[] = []
  let named = label.split('#')[0] !== ''
  for (let at = label.indexOf('#'); at !== -1; at = label.indexOf('#', at + 1)) {
    const next = label.slice(at + 1).split('#')[0] !== ''
    breaks.push({ at, shown: named && next ? ' › ' : '' })
    named ||= next
  }
  return breaks
}

/** `Note › Heading` — what an embed of part of a note should call itself. */
export function sectionLabel(title: string, heading: string | null, block: string | null): string {
  const part = heading ? heading.split('#').filter(Boolean).join(' › ') : block ? `^${block}` : ''
  // An embed of the note it is in names no note, and is called by its part alone (decision 256).
  return [title, part].filter(Boolean).join(' › ')
}
