/**
 * A note's first heading, renamed with the note from its title (decision 512).
 *
 * A first heading that repeats the note's name is hidden under the title, which says it (decision 32). Renamed from
 * the title, the two differed and the old name appeared under the new one. The heading changes only when it was
 * exactly the old name: one in other words, case or marks is the note's own.
 */
import { frontmatterBlock } from './visible-text'

const HEADING = /^( {0,3}#[ \t]+)(.*?)(?:[ \t]+#+)?[ \t]*$/
/** The underline of a first-level heading written in words over `===`, renamed as one written with `#` is. */
const SETEXT_RULE = /^ {0,3}=+[ \t]*$/

/** The change that renames the note's first heading, the line below any frontmatter; null when it is not the name. */
export function renamedHeading(
  text: string,
  oldName: string,
  newName: string
): { from: number; to: number; insert: string } | null {
  if (oldName === newName) return null
  const start = frontmatterBlock(text).length
  const [line, rule] = text
    .slice(start)
    .split('\n', 2)
    .map((one) => one.replace(/\r$/, ''))
  const heading = HEADING.exec(line)
  const words = heading ? heading[2] : rule !== undefined && SETEXT_RULE.test(rule) ? line : null
  if (words !== oldName) return null
  const from = start + (heading ? heading[1].length : 0)
  return { from, to: from + oldName.length, insert: newName }
}
