import { blankHtmlComments, frontmatterBlock, proseLines, visibleText } from './visible-text'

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

const WHOLE_TAG_RE = new RegExp(`^${TAG_NAME}$`, 'u')

const TYPED_TAG_RE = new RegExp(String.raw`(?:^|\s)#([${TAG_CHARS}]+)$`, 'u')

/**
 * Where the name of a tag being typed starts in `before`, a line's text up to the caret, or null when there is none:
 * a `#` at the line's start or after a space, as the index counts a tag, with a character after it. Suggestions opened
 * for any `#`, so `I write C#` then Enter took the first tag and wrote `C#a` (third audit, editor 4).
 */
export function tagBeingTyped(before: string): number | null {
  const match = TYPED_TAG_RE.exec(before)
  return match ? before.length - match[1].length : null
}

/** Whether `tag` is `parent` or a tag nested under it, as `proj/alpha` is under `proj` (decision 366), in any case. */
export function isWithinTag(tag: string, parent: string): boolean {
  const [inner, outer] = [tag.toLowerCase(), parent.toLowerCase()]
  return inner === outer || inner.startsWith(`${outer}/`)
}

/** A tag, after each tag it is nested under that is a tag of its own: `proj`, `proj/alpha`, `proj/alpha/one`. */
function withGroups(tag: string): string[] {
  const groups = [...tag.matchAll(/\//g)].map((slash) => tag.slice(0, slash.index))
  return [...groups.filter((group) => WHOLE_TAG_RE.test(group)), tag]
}

/**
 * Every tag with the number of notes it holds, most first. A note counts once toward each tag its tags are nested
 * under, as a `tag:` search holds it (decision 366). Tags that differ only in case are one, as in Obsidian, listed
 * under the spelling most notes use, the one that sorts first when as many use each (decision 489).
 */
export function countTags(noteTags: Iterable<readonly string[]>): { tag: string; count: number }[] {
  const spellings = new Map<string, Map<string, number>>()
  for (const tags of noteTags) {
    const inNote = new Map<string, string>()
    for (const tag of tags.flatMap(withGroups)) if (!inNote.has(tag.toLowerCase())) inNote.set(tag.toLowerCase(), tag)
    for (const [key, tag] of inNote) {
      const used = spellings.get(key) ?? new Map<string, number>()
      spellings.set(key, used.set(tag, (used.get(tag) ?? 0) + 1))
    }
  }
  return [...spellings.values()]
    .map((used) => ({ tag: mostUsed(used), count: [...used.values()].reduce((sum, notes) => sum + notes, 0) }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
}

/** The spelling most notes use, by code unit when as many use each, so main and the renderer agree. */
function mostUsed(used: Map<string, number>): string {
  return [...used].sort(([a, n], [b, m]) => m - n || Number(a > b) - Number(a < b))[0][0]
}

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
  // In any case, as the tag list counts them (decision 489).
  const inText = new RegExp(`(^|\\s)#${name}(?![${TAG_LETTERS}])`, 'giu')
  const inList = new RegExp(`(^|[\\s,\\[])(["']?)(#?)${name}(?=/|["']?[ \\t\\r]*(?:,|\\]|$))`, 'giu')
  // In a string of tags a space also ends one, as it parts them (decision 328).
  const inString = new RegExp(`(^|[\\s,])(["']?)(#?)${name}(?=/|[ \\t]|["']?[ \\t\\r]*(?:,|$))`, 'giu')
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
  // A tag in an HTML comment is not counted, so it is not renamed either (decision 486).
  const shown = blankHtmlComments(lines)
  return lines.map((line, index) => (prose[index] ? renameVisible(line, shown[index], tag, to) : line)).join('\n')
}

/**
 * Found in the line as the parser sees it, `shown` with comments blanked, asides and inline code blanked too, and
 * renamed at the same columns.
 */
function renameVisible(line: string, shown: string, tag: RegExp, to: string): string {
  let out = ''
  let done = 0
  for (const match of visibleText(shown).matchAll(tag)) {
    out += `${line.slice(done, match.index)}${match[1]}#${to}`
    done = match.index + match[0].length
  }
  return out + line.slice(done)
}
