import { visibleText } from './visible-text'

/**
 * The tags a note's frontmatter gives, and renaming a tag in a note (decision 215). A rename touches only what
 * the vault counts as the tag: `#tag` in the text outside code blocks and `%%` comments, and the entries of the
 * frontmatter's `tags`. It rewrote the word anywhere in the frontmatter, so renaming `garden` changed
 * `summary: plan the garden`, and `#garden` inside code.
 */

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/
const FENCE = /^\s*(```|~~~)/
const COMMENT_FENCE = /^\s*%%\s*$/
const TAGS_KEY = /^(tags[ \t]*:)(.*)$/
const LIST_ITEM = /^\s*-(\s|$)/

/** A list or a comma string, as the text's own tags are written: without the `#` YAML needs quoted. */
export function frontmatterTags(value: unknown): string[] {
  const entries = Array.isArray(value) ? value.filter((entry) => entry != null).map(String) : typeof value === 'string' ? value.split(',') : []
  return entries.map((entry) => entry.trim().replace(/^#/, '')).filter(Boolean)
}

/** The note with tag `from`, and the tags nested under it, renamed to `to`. */
export function renameTagIn(raw: string, from: string, to: string): string {
  const name = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const inText = new RegExp(`(^|\\s)#${name}(?![\\p{L}\\p{N}_\\-])`, 'gu')
  const inList = new RegExp(`(^|[\\s,\\[])(["']?)(#?)${name}(?=/|["']?[ \\t\\r]*(?:,|\\]|$))`, 'gu')
  const front = FRONTMATTER.exec(raw)?.[0] ?? ''
  return renameInFrontmatter(front, inList, to) + renameInText(raw.slice(front.length), inText, to)
}

function renameInFrontmatter(block: string, entry: RegExp, to: string): string {
  const swap = (_: string, lead: string, quote: string, hash: string): string => `${lead}${quote}${hash}${to}`
  let inList = false
  return block
    .split('\n')
    .map((line) => {
      const key = TAGS_KEY.exec(line)
      if (key) {
        inList = key[2].trim() === ''
        return key[1] + key[2].replace(entry, swap)
      }
      inList &&= LIST_ITEM.test(line)
      return inList ? line.replace(entry, swap) : line
    })
    .join('\n')
}

/** Line by line, passing over what the note's parser passes over, so the rename and the tag count agree. */
function renameInText(text: string, tag: RegExp, to: string): string {
  let inFence = false
  let inComment = false
  return text
    .split('\n')
    .map((line) => {
      if (FENCE.test(line)) inFence = !inFence
      else if (!inFence && COMMENT_FENCE.test(line)) inComment = !inComment
      else if (!inFence && !inComment) return renameVisible(line, tag, to)
      return line
    })
    .join('\n')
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
