/**
 * The shape of a note as sticky scroll and folding read it: where its code
 * blocks run, and which headings a line sits under. Lines are counted from 0.
 */

import { closesFence, fenceOpening, type FenceOpening } from '@shared/fences'
import { headingText } from '@shared/sections'
import { setextAsAtx } from '@shared/setext'

export interface FenceSpan {
  start: number
  /** The closing fence, or the last line when the block is left open. */
  end: number
}

const HEADING = /^ {0,3}(#{1,6})\s+(.*\S)\s*$/

/** Code blocks close on a fence of the same character, at least as long as the one that opened them. */
export function fenceSpans(lines: string[]): FenceSpan[] {
  const spans: FenceSpan[] = []
  let open: { start: number; fence: FenceOpening } | null = null
  lines.forEach((line, index) => {
    if (open === null) {
      const fence = fenceOpening(line)
      if (fence) open = { start: index, fence }
    } else if (closesFence(line, open.fence)) {
      spans.push({ start: open.start, end: index })
      open = null
    }
  })
  if (open !== null) spans.push({ start: (open as { start: number }).start, end: lines.length - 1 })
  return spans
}

/** The last line of the code block that opens on `line`, or null when none opens there. */
export function fenceEnd(lines: string[], line: number): number | null {
  return fenceSpans(lines).find((span) => span.start === line)?.end ?? null
}

export interface StickyLine {
  line: number
  text: string
  /** A heading's level, or 0 for a code block's opening line. */
  level: number
}

/**
 * What stays pinned while `top` is the first line in view: the headings it
 * sits under, outermost first, and the opening line of a code block it is in.
 */
export function stickyLines(lines: string[], top: number): StickyLine[] {
  const spans = fenceSpans(lines)
  // The blocks are in order and do not overlap, so one walk down them serves
  // every line: searching them all per line grew with lines times blocks (decision 128).
  let next = 0
  const blockAt = (line: number): FenceSpan | undefined => {
    while (next < spans.length && spans[next].end < line) next++
    return spans[next] !== undefined && spans[next].start <= line ? spans[next] : undefined
  }
  const chain: StickyLine[] = []
  // A setext heading is pinned as a `#` one is (decision 490).
  const headingLines = setextAsAtx(lines)
  for (let line = 0; line < top; line++) {
    const heading = blockAt(line) ? null : HEADING.exec(headingLines[line])
    if (!heading) continue
    const level = heading[1].length
    while (chain.length > 0 && chain[chain.length - 1].level >= level) chain.pop()
    chain.push({ line, text: headingText(heading[2]), level })
  }
  const block = blockAt(top)
  if (block && block.start < top) chain.push({ line: block.start, text: lines[block.start].trim(), level: 0 })
  return chain
}
