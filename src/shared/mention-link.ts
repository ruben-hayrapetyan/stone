/**
 * Unlinked mentions: plain text that names a note, and turning one into a link.
 * The vault finds them and the Links panel links them, and both read names
 * here. Linking looked only for the note's heading, so a mention found by its
 * file name or an alias could not be linked; and it rewrote the line from the
 * 200 characters the panel shows, so the rest of a long line and its indent
 * were lost (decision 183).
 */

import { blankHtmlComments, frontmatterBlock, proseLines, visibleText } from './visible-text'

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Links and markdown links, then web addresses: a name inside one is part of it, and linking it would break it. */
const LINKS = /!?\[\[[^\]]*\]\]|\[[^\]]*\]\([^)]*\)/g
const WEB_ADDRESS = /https?:\/\/\S+/g

const blank = (match: string): string => ' '.repeat(match.length)

/**
 * The line as mentions are read in it, with code, asides, links and web addresses blanked and columns kept
 * (decision 217). A name inside `[[Alias target|shown]]` was found as a mention, and Link nested a link in it.
 */
function plainText(line: string): string {
  // Links first, so an address run up against a link does not take the link's opening with it.
  return visibleText(line).replace(LINKS, blank).replace(WEB_ADDRESS, blank)
}

/** What a note goes by in plain text: its file name, its heading and its aliases, three letters or more. */
export function mentionNames(relPath: string, title: string, aliases: readonly string[]): string[] {
  const fileName = relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.md$/i, '')
  const names: string[] = []
  for (const raw of [fileName, title, ...aliases]) {
    const name = raw.trim()
    if (name.length >= 3 && !names.some((kept) => kept.toLowerCase() === name.toLowerCase())) names.push(name)
  }
  return names
}

/**
 * What stands inside a word in any alphabet. It was `\w`, which knows only A to Z, so "Еревану" was a mention of
 * the note "Ереван", and Link wrote `[[Ереван]]у` (decision 276).
 */
const WORD_CHAR = String.raw`\p{L}\p{M}\p{N}_`

/** A name standing as a word, in any case, not inside another word or a `[[link]]`. Longer names are tried first. */
export function mentionPattern(names: readonly string[], flags = 'i'): RegExp {
  const longestFirst = [...names].sort((a, b) => b.length - a.length).map(escapeRegex)
  return new RegExp(`(?<![${WORD_CHAR}[])(${longestFirst.join('|')})(?![${WORD_CHAR}\\]])`, `${flags}u`)
}

/** The line with its first mention made a link, as it was typed, or null when it names none of the names. */
export function linkFirstMention(line: string, names: readonly string[]): string | null {
  if (names.length === 0) return null
  const found = mentionPattern(names).exec(plainText(line))
  if (!found) return null
  const end = found.index + found[0].length
  return `${line.slice(0, found.index)}[[${found[0]}]]${line.slice(end)}`
}


/** The lines of prose that mention one of the names, counted from the note's first line. */
export function mentionLines(raw: string, names: readonly string[]): number[] {
  if (names.length === 0) return []
  const pattern = mentionPattern(names)
  const front = frontmatterBlock(raw)
  const skipped = front.split('\n').length - 1
  // A name in an HTML comment is no mention to link (decision 486).
  const lines = blankHtmlComments(raw.slice(front.length).split('\n'))
  const prose = proseLines(lines)
  return lines.flatMap((line, index) => (prose[index] && pattern.test(plainText(line)) ? [skipped + index] : []))
}
