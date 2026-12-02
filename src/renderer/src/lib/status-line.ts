/**
 * What the status bar says, as VS Code's does: where the cursor is, how much is
 * selected, how long the note is, and what is switched on or running.
 */

const FRONTMATTER = /^---\n[\s\S]*?\n---(?:\n|$)/
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu
/** An adult's silent reading speed, the figure reading-time estimates commonly use. */
const WORDS_PER_MINUTE = 230

export function countWords(markdown: string): number {
  return markdown.replace(FRONTMATTER, '').match(WORD)?.length ?? 0
}

export function readingMinutes(words: number): number {
  return Math.ceil(words / WORDS_PER_MINUTE)
}

export interface StatusInput {
  /** From 1; null when no note has the cursor. */
  line: number | null
  column: number
  selections: number
  selectedChars: number
  words: number
  vim: boolean
  /** Names of the code sessions running for this note. */
  sessions: string[]
}

export function statusItems(input: StatusInput): string[] {
  const items: string[] = []
  if (input.line !== null) {
    items.push(`Ln ${input.line}, Col ${input.column}`)
    const selected = input.selectedChars > 0 ? `(${input.selectedChars} selected)` : ''
    if (input.selections > 1) items.push(`${input.selections} selections${selected ? ` ${selected}` : ''}`)
    else if (selected) items.push(selected)
  }
  items.push(`${input.words} ${input.words === 1 ? 'word' : 'words'}`)
  if (input.words > 0) items.push(`${readingMinutes(input.words)} min read`)
  if (input.vim) items.push('Vim')
  for (const session of input.sessions) items.push(`${session} running`)
  return items
}
