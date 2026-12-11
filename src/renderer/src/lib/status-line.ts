/**
 * What the status bar says, as VS Code's does: where the cursor is, how much is
 * selected, how long the note is, and what is switched on or running.
 */

const FRONTMATTER = /^---\n[\s\S]*?\n---(?:\n|$)/
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu

export function countWords(markdown: string): number {
  return markdown.replace(FRONTMATTER, '').match(WORD)?.length ?? 0
}

export interface StatusInput {
  /** From 1; null when no note has the cursor. */
  line: number | null
  column: number
  selections: number
  selectedChars: number
  /** Null in a code or text file, which is not prose (decision 164). */
  words: number | null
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
  if (input.words !== null) items.push(`${input.words} ${input.words === 1 ? 'word' : 'words'}`)
  if (input.vim) items.push('Vim')
  for (const session of input.sessions) items.push(`${session} running`)
  return items
}
