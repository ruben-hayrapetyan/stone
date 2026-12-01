/**
 * Searching Settings, as VS Code does: rows that do not match are hidden, and
 * a section stays only while it has rows left. A row is searched together with
 * its section's name, so "claude key" finds the API key row under Claude.
 */

export interface SettingsSection {
  title: string
  rows: string[]
}

export interface SectionMatch {
  show: boolean
  rows: boolean[]
}

const wordsOf = (text: string): string[] => text.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** Every word typed is the start of some word in the text. */
function mentions(text: string, typed: string[]): boolean {
  const words = wordsOf(text)
  return typed.every((part) => words.some((word) => word.startsWith(part)))
}

export function matchSettings(sections: SettingsSection[], query: string): SectionMatch[] {
  const typed = wordsOf(query)
  return sections.map(({ title, rows }) => {
    const shown = rows.map((row) => mentions(`${title} ${row}`, typed))
    return { show: rows.length === 0 ? mentions(title, typed) : shown.some(Boolean), rows: shown }
  })
}

// A section scrolled to from the list lands a pixel or two short of the top.
const REACHED = 8

/** The index of the section at the top of the scrolled list, from each section's top; -1 when there are none. */
export function sectionInView(tops: number[], scrollTop: number): number {
  if (tops.length === 0) return -1
  let index = 0
  tops.forEach((top, i) => {
    if (top <= scrollTop + REACHED) index = i
  })
  return index
}
