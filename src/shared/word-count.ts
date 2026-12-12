/**
 * How many words a note has: the one count shown under its name and in the status bar, which used to
 * disagree (decision 189). Code is not prose, so a fenced block counts for nothing, and one left open runs
 * to the end of the note as it does when the note is shown. Only the words a reader sees count: a list's
 * number, a task's tick, a link's address and the note an alias stands for are markup, and a bare web
 * address is one word, not one per dot and slash (decision 202).
 */

import { closesFence, fenceOpening, type FenceOpening } from './fences'
import { frontmatterBlock } from './visible-text'
import { LINK_INSIDE } from './markdown-link'

const LIST_MARK = /^([ \t]*)(?:[-*+]|\d+[.)])[ \t]+(?:\[[^\]\n]\](?=[ \t]|$))?/gm
const LINK_ADDRESS = new RegExp(String.raw`\]\((?:${LINK_INSIDE})?\)`, 'g')
const ALIASED_LINK = /\[\[[^\]|]*\|([^\]]*)\]\]/g
const WEB_ADDRESS = /\b(?:[a-z][a-z0-9+.-]*:\/\/|mailto:)[^\s<>]+/gi
// A combining mark is part of its word; without marks each piece of a Hindi word between its vowel signs counted (decision 278).
// Chinese and Japanese put no spaces between words, and are counted a character to a word, as Word and Obsidian
// count them; a paragraph had counted as one. A number's separators join it, so 1,000 and 3.14 are one word each
// (decision 315).
const EACH_A_WORD = String.raw`\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}`
const RUN = String.raw`(?:(?![${EACH_A_WORD}])[\p{L}\p{M}\p{N}])+`
const WORD = new RegExp(String.raw`[${EACH_A_WORD}]|${RUN}(?:(?:['’-]|(?<=\p{N})[.,](?=\p{N}))${RUN})*`, 'gu')

export function countWords(markdown: string): number {
  const seen = withoutCode(markdown.slice(frontmatterBlock(markdown).length))
    .replace(LIST_MARK, '$1')
    .replace(LINK_ADDRESS, ']')
    .replace(ALIASED_LINK, '$1')
    .replace(WEB_ADDRESS, 'address')
  return seen.match(WORD)?.length ?? 0
}

/**
 * The text without its code blocks, found by the fence rule the editor and the index use (decision 260). A pattern
 * of its own did not close a block on a longer fence, so the words after it went uncounted, and did not see a fence
 * indented by a space or two, so its code was counted.
 */
function withoutCode(text: string): string {
  let fence: FenceOpening | null = null
  return text
    .split(/\r?\n/)
    .filter((line) => {
      if (fence) {
        if (closesFence(line, fence)) fence = null
        return false
      }
      fence = fenceOpening(line)
      return !fence
    })
    .join('\n')
}
