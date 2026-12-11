/**
 * Unlinked mentions: plain text that names a note, and turning one into a link.
 * The vault finds them and the Links panel links them, and both read names
 * here. Linking looked only for the note's heading, so a mention found by its
 * file name or an alias could not be linked; and it rewrote the line from the
 * 200 characters the panel shows, so the rest of a long line and its indent
 * were lost (decision 183).
 */

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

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

/** A name standing as a word, in any case, not inside another word or a `[[link]]`. Longer names are tried first. */
export function mentionPattern(names: readonly string[], flags = 'i'): RegExp {
  const longestFirst = [...names].sort((a, b) => b.length - a.length).map(escapeRegex)
  return new RegExp(`(?<![\\w[])(${longestFirst.join('|')})(?![\\w\\]])`, flags)
}

/** The line with its first mention made a link, as it was typed, or null when it names none of the names. */
export function linkFirstMention(line: string, names: readonly string[]): string | null {
  if (names.length === 0) return null
  const found = mentionPattern(names).exec(line)
  if (!found) return null
  const end = found.index + found[0].length
  return `${line.slice(0, found.index)}[[${found[0]}]]${line.slice(end)}`
}
