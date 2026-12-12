/**
 * The line commands VS Code has and CodeMirror does not: sort lines, join
 * lines and change case. Each takes the selected text and returns its
 * replacement; `editor/line-commands.ts` applies them at every cursor.
 */

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

/** Sorted as people count: numbers by value, case ignored; equal lines keep their order. */
export function sortLines(text: string): string {
  const trailing = text.endsWith('\n')
  const lines = (trailing ? text.slice(0, -1) : text).split('\n')
  const sorted = lines.map((line, at) => ({ line, at })).sort((a, b) => collator.compare(a.line, b.line) || a.at - b.at)
  return sorted.map(({ line }) => line).join('\n') + (trailing ? '\n' : '')
}

/** One line: each line after the first loses its indent and is joined with a single space. */
export function joinLines(text: string): string {
  const [first, ...rest] = text.split('\n')
  return rest.reduce((joined, line) => {
    const next = line.trimStart()
    if (!next) return joined
    return joined.endsWith(' ') || joined === '' ? joined + next : `${joined} ${next}`
  }, first)
}

export type CaseMode = 'upper' | 'lower' | 'title'

/**
 * A letter that starts a word: one not after a letter, a mark, a digit or an apostrophe. With accents typed apart
 * from their letters, "été" became "ÉTé" (decision 278).
 */
const WORD_START = /(?<![\p{L}\p{M}\p{N}'’])\p{L}/gu

export function changeCase(text: string, mode: CaseMode): string {
  if (mode === 'upper') return text.toUpperCase()
  if (mode === 'lower') return text.toLowerCase()
  return text.toLowerCase().replace(WORD_START, (letter) => letter.toUpperCase())
}
