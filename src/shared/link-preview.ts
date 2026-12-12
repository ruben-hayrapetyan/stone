/**
 * What a preview of a link's target shows: an embed in the editor, and the card over a hovered link
 * (decision 206). Both show the note, or only the section or block the link names, so they share one answer.
 */
import { withoutTitleHeading } from './note-excerpt'
import { sectionLabel, sliceSection, splitTarget } from './sections'
import { frontmatterBlock } from './visible-text'

export interface Preview {
  /** The note's title, with the heading or block after it when the link names one. */
  title: string
  body: string
  /** True when the link names a heading or block the note does not have. */
  missing: boolean
}

export function previewOf(content: string, title: string, target: string): Preview {
  const { heading, block } = splitTarget(target)
  // The frontmatter the index reads, not text up to the first three dashes, which a value such as
  // "Q1 --- Q2" holds (decision 261).
  const body = content.slice(frontmatterBlock(content).length).trim()
  const label = sectionLabel(title, heading, block)
  // The title is the note's first heading as often as not, and a preview shows it once (decision 368).
  if (!heading && !block) return { title: label, body: withoutTitleHeading(body, title).trim(), missing: false }

  const section = sliceSection(body, heading, block)
  if (section === null) return { title: label, body: '', missing: true }

  // The title already names the heading, and a preview shows plain text, so the heading line would only
  // repeat it as `## Part 2`.
  const lines = section.split('\n')
  const shown = /^ {0,3}#{1,6}\s/.test(lines[0]) ? lines.slice(1) : lines
  return { title: label, body: shown.join('\n').trim(), missing: false }
}

/** What a preview says in place of a heading or block the note does not have. */
export function missingPart(target: string): string {
  const { heading, block } = splitTarget(target)
  return `That note has no "${heading ?? `^${block}`}".`
}
