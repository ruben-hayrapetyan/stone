/**
 * How many words a note has: the one count shown under its name and in the status bar, which used to
 * disagree (decision 189). Code is not prose, so a fenced block counts for nothing, and one left open runs
 * to the end of the note as it does when the note is shown. Only the words a reader sees count: a list's
 * number, a task's tick, a link's address and the note an alias stands for are markup, and a bare web
 * address is one word, not one per dot and slash (decision 202).
 */

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/
const CODE_BLOCK = /^(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^\1[ \t]*\r?$|(?![\s\S]))/gm
const LIST_MARK = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+(?:\[[^\]\n]\](?=[ \t]|$))?/gm
const LINK_ADDRESS = /\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"]*")?\)/g
const ALIASED_LINK = /\[\[[^\]|]*\|([^\]]*)\]\]/g
const WEB_ADDRESS = /\b(?:[a-z][a-z0-9+.-]*:\/\/|mailto:)[^\s<>]+/gi
const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu

export function countWords(markdown: string): number {
  const seen = markdown
    .replace(FRONTMATTER, '')
    .replace(CODE_BLOCK, '')
    .replace(LIST_MARK, '$1')
    .replace(LINK_ADDRESS, ']')
    .replace(ALIASED_LINK, '$1')
    .replace(WEB_ADDRESS, 'address')
  return seen.match(WORD)?.length ?? 0
}
