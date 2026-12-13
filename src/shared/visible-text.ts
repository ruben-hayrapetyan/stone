/**
 * A line as links and tags see it: `%%asides%%` and `inline code` blanked to spaces, so nothing inside them
 * counts and what is found keeps its columns (decision 216). The problem marks read lines this way, but the
 * vault's index read links and tags inside inline code, so a note that showed `[[Plan]]` as code was listed
 * among Plan's links.
 */

import { closesFence, fenceOpening, type FenceOpening } from './fences'

const INLINE_COMMENT = /%%.*?%%/g
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/
const COMMENT_FENCE = /^\s*%%\s*$/

const blank = (match: string): string => ' '.repeat(match.length)

/**
 * CommonMark's backslash escape: a backslash makes the ASCII punctuation mark after it a plain character, so
 * `\*not bold\*` reads "*not bold*". Only a hover read it so (decision 301).
 */
const ESCAPE = /\\([!-/:-@[-`{-~])/g
const HELD_ESCAPE = /\u0001(\d+)\u0001/g

/** Each escape set aside in `marks` as a placeholder, so no markup pattern reads its mark. */
export function setEscapesAside(text: string, marks: string[]): string {
  return text.replaceAll('\u0001', '').replace(ESCAPE, (_, mark: string) => `\u0001${marks.push(mark) - 1}\u0001`)
}

/** The escapes set aside put back, each written as `write` has it: the mark alone, or as typed. */
export function putEscapesBack(text: string, marks: string[], write: (mark: string) => string): string {
  return text.replace(HELD_ESCAPE, (_, n: string) => write(marks[Number(n)]))
}

/**
 * A `code span` as CommonMark and the editor read one: it opens on a whole run of ticks and closes on the next run
 * exactly as long, so ``` ``a `b` c`` ``` is one span. A longer run had closed it at its first ticks, and the
 * index, the exporter and rename each read the rest of the line differently from the editor (decision 244). A run
 * that nothing closes is text, and the line is read on after it. A new one each time, as it is global.
 */
export function inlineCodePattern(): RegExp {
  return /(?<!`)(`+)(?!`)(?:[^`]|(?<!`)(?!\1(?!`))`+(?!`))+?(?<!`)\1(?!`)/g
}

/** A code span's text: its ticks off, and one space off each end when both ends have one, as CommonMark has it. */
export function codeSpanText(span: string, ticks: string): string {
  const code = span.slice(ticks.length, -ticks.length)
  return /^ [\s\S]*[^ ][\s\S]* $/.test(code) ? code.slice(1, -1) : code
}

/** Code spans before asides: a `%%` inside code is code, as the editor and the exporter read it (decision 235). */
export function visibleText(line: string): string {
  return line.replace(inlineCodePattern(), blank).replace(INLINE_COMMENT, blank)
}

/**
 * The line with its asides cut out, for a task's, heading's or block's text. Asides are found with code spans
 * blanked, so `%%` inside code stays (decision 241); cutting them from the raw line had joined two code spans
 * holding `%%` into one aside and dropped the text between.
 */
export function withoutAsides(line: string): string {
  const prose = line.replace(inlineCodePattern(), blank)
  let kept = ''
  let from = 0
  for (const aside of prose.matchAll(INLINE_COMMENT)) {
    kept += line.slice(from, aside.index)
    from = aside.index + aside[0].length
  }
  return kept + line.slice(from)
}

/** The frontmatter block a note starts with, closing line and all, or '' when it has none. */
export function frontmatterBlock(raw: string): string {
  return FRONTMATTER.exec(raw)?.[0] ?? ''
}

/** How many lines the frontmatter block takes, so a reader of lines can start below it; 0 when there is none. */
export function frontmatterLines(raw: string): number {
  const block = frontmatterBlock(raw)
  return block ? block.replace(/\r?\n$/, '').split('\n').length : 0
}

/** Whether each line is prose as the note's parser reads it: not in a code block or a `%%` block, nor their fences. */
export function proseLines(lines: readonly string[]): boolean[] {
  let fence: FenceOpening | null = null
  let inComment = false
  return lines.map((line) => {
    if (fence) {
      if (closesFence(line, fence)) fence = null
      return false
    }
    const opening = fenceOpening(line)
    if (opening) fence = opening
    else if (COMMENT_FENCE.test(line)) inComment = !inComment
    else return !inComment
    return false
  })
}

/**
 * Where each line's HTML comments are, as [from, to) columns. Only in prose: a comment written in a code block, a
 * code span or a `%%` block is not one. One that nothing closes runs to the end, as in the excerpt.
 */
function htmlCommentSpans(lines: readonly string[]): [number, number][][] {
  const prose = proseLines(lines)
  let open = false
  return lines.map((line, n) => {
    const spans: [number, number][] = []
    if (!prose[n]) return spans
    const visible = line.replace(inlineCodePattern(), blank)
    let start = 0
    let at = 0
    for (let next = visible.indexOf(open ? '-->' : '<!--', at); next !== -1; next = visible.indexOf(open ? '-->' : '<!--', at)) {
      if (open) spans.push([start, next + 3])
      else start = next
      at = next + (open ? 3 : 4)
      open = !open
    }
    if (open) spans.push([start, line.length])
    return spans
  })
}

/**
 * The lines with their HTML comments taken out, as every reader of markdown hides them; the export printed them
 * (decision 302). A line that held nothing but comment is left blank.
 */
export function withoutHtmlComments(lines: readonly string[]): string[] {
  const spans = htmlCommentSpans(lines)
  return lines.map((line, n) => {
    let text = ''
    let at = 0
    for (const [from, to] of spans[n]) {
      text += line.slice(at, from)
      at = to
    }
    text += line.slice(at)
    return text.trim() === '' && text !== line ? '' : text
  })
}

/**
 * The lines with their HTML comments blanked to spaces, so a reader treats one as a `%%` aside: its links, tags,
 * tasks and headings do not count, and what is found outside keeps its columns (decision 486).
 */
export function blankHtmlComments(lines: readonly string[]): string[] {
  const spans = htmlCommentSpans(lines)
  return lines.map((line, n) =>
    spans[n].reduce((text, [from, to]) => text.slice(0, from) + blank(text.slice(from, to)) + text.slice(to), line)
  )
}
