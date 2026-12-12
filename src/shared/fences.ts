/**
 * Code fences as CommonMark and the editor read them (decision 238). A fence closes only on its own character, at
 * least as many of them, with nothing after; the readers that closed a fence on any fence line ended a four-backtick
 * block at the ```` ``` ```` example inside it and read the rest of the example as prose.
 */

/** The line that opened a fence: its run of backticks or tildes, and the info string after it. */
export interface FenceOpening {
  mark: string
  info: string
}

const OPENING = /^\s*(`{3,}|~{3,})(.*)$/
const CLOSING = /^\s*(`{3,}|~{3,})\s*$/

/** The fence a line opens, or null. A backtick fence's info holds no backtick: "```a```" is inline code. */
export function fenceOpening(line: string): FenceOpening | null {
  const match = OPENING.exec(line)
  if (!match || (match[1][0] === '`' && match[2].includes('`'))) return null
  return { mark: match[1], info: match[2].trim() }
}

/** Whether a line closes the fence `opening` began. */
export function closesFence(line: string, opening: Pick<FenceOpening, 'mark'>): boolean {
  const match = CLOSING.exec(line)
  return match !== null && match[1][0] === opening.mark[0] && match[1].length >= opening.mark.length
}
