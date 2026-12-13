/**
 * A note's first heading, renamed with the note from its title (decision 512).
 *
 * A first heading that repeats the note's name is hidden under the title, which says it (decision 32). Renamed from
 * the title, the two differed and the old name appeared under the new one. The heading changes only when it was
 * exactly the old name: one in other words, case or marks is the note's own.
 */
import { frontmatterBlock } from './visible-text'

const HEADING = /^( {0,3}#[ \t]+)(.*?)(?:[ \t]+#+)?[ \t]*$/

/** The change that renames the note's first heading, the line below any frontmatter; null when it is not the name. */
export function renamedHeading(
  text: string,
  oldName: string,
  newName: string
): { from: number; to: number; insert: string } | null {
  if (oldName === newName) return null
  const start = frontmatterBlock(text).length
  const end = text.indexOf('\n', start)
  const line = text.slice(start, end < 0 ? text.length : end).replace(/\r$/, '')
  const heading = HEADING.exec(line)
  if (heading?.[2] !== oldName) return null
  const from = start + heading[1].length
  return { from, to: from + oldName.length, insert: newName }
}
