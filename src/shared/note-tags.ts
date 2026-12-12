import { frontmatterBlock, proseLines, visibleText } from './visible-text'

/**
 * The tags a note's frontmatter gives, and renaming a tag in a note (decision 215). A rename touches only what
 * the vault counts as the tag: `#tag` in the text outside code blocks and `%%` comments, and the entries of the
 * frontmatter's `tags`. It rewrote the word anywhere in the frontmatter, so renaming `garden` changed
 * `summary: plan the garden`, and `#garden` inside code.
 */

/** What stands inside a tag's name in any alphabet. It took no marks, so `#हिन्दी` was the tag `#ह` (decision 277). */
const TAG_LETTERS = String.raw`\p{L}\p{M}\p{N}_\-`

/** What a tag is made of after its `#`, `/` nesting one tag in another; for the class of a pattern with the `u` flag. */
export const TAG_CHARS = `${TAG_LETTERS}/`

/**
 * A tag's name after its `#`, for a pattern with the `u` flag: tag characters, one of them neither a digit nor `/`,
 * as Obsidian has it, so "fixed in #123" or "ranked #1" names no tag (decision 364). Each reader of tags builds on it.
 */
export const TAG_NAME = String.raw`(?![\p{Nd}/]*(?![${TAG_CHARS}]))[${TAG_CHARS}]+`

const TAGS_KEY = /^(tags[ \t]*:)(.*)$/
const LIST_ITEM = /^\s*-(\s|$)/

/**
 * A list, or a string of tags parted by commas or spaces, as the text's own tags are written: without the `#` YAML
 * needs quoted. A tag never holds a space, and `tags: work home` was the one tag "work home" (decision 328). A list's
 * entries are kept whole (decision 215).
 */
export function frontmatterTags(value: unknown): string[] {
  const entries = Array.isArray(value)
    ? value.filter((entry) => entry != null).map(String)
    : typeof value === 'string'
      ? value.split(/[\s,]+/)
      : []
  return entries.map((entry) => entry.trim().replace(/^#/, '')).filter(Boolean)
}

/** The note with tag `from`, and the tags nested under it, renamed to `to`. */
export function renameTagIn(raw: string, from: string, to: string): string {
  const name = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const inText = new RegExp(`(^|\\s)#${name}(?![${TAG_LETTERS}])`, 'gu')
  const inList = new RegExp(`(^|[\\s,\\[])(["']?)(#?)${name}(?=/|["']?[ \\t\\r]*(?:,|\\]|$))`, 'gu')
  // In a string of tags a space also ends one, as it parts them (decision 328).
  const inString = new RegExp(`(^|[\\s,])(["']?)(#?)${name}(?=/|[ \\t]|["']?[ \\t\\r]*(?:,|$))`, 'gu')
  const front = frontmatterBlock(raw)
  return renameInFrontmatter(front, inList, inString, to) + renameInText(raw.slice(front.length), inText, to)
}

function renameInFrontmatter(block: string, entry: RegExp, inString: RegExp, to: string): string {
  const swap = (_: string, lead: string, quote: string, hash: string): string => `${lead}${quote}${hash}${to}`
  let inList = false
  return block
    .split('\n')
    .map((line) => {
      const key = TAGS_KEY.exec(line)
      if (key) {
        inList = key[2].trim() === ''
        return key[1] + key[2].replace(key[2].trim().startsWith('[') ? entry : inString, swap)
      }
      inList &&= LIST_ITEM.test(line)
      return inList ? line.replace(entry, swap) : line
    })
    .join('\n')
}

/** Line by line, passing over what the note's parser passes over, so the rename and the tag count agree. */
function renameInText(text: string, tag: RegExp, to: string): string {
  const lines = text.split('\n')
  const prose = proseLines(lines)
  return lines.map((line, index) => (prose[index] ? renameVisible(line, tag, to) : line)).join('\n')
}

/** Found in the line as the parser sees it, asides and inline code blanked, and renamed at the same columns. */
function renameVisible(line: string, tag: RegExp, to: string): string {
  let out = ''
  let done = 0
  for (const match of visibleText(line).matchAll(tag)) {
    out += `${line.slice(done, match.index)}${match[1]}#${to}`
    done = match.index + match[0].length
  }
  return out + line.slice(done)
}
