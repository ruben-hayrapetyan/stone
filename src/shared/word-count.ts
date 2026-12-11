/**
 * How many words a note has: the one count shown under its name and in the status bar, which used to
 * disagree (decision 189). Code is not prose, so a fenced block counts for nothing, and one left open runs
 * to the end of the note as it does when the note is shown.
 */

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/
const CODE_BLOCK = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[ \t]*\r?$|(?![\s\S]))/gm
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu

export function countWords(markdown: string): number {
  return markdown.replace(FRONTMATTER, '').replace(CODE_BLOCK, '').match(WORD)?.length ?? 0
}
