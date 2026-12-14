import { TAG_CHARS, TAG_NAME } from '@shared/note-tags'

/** How the tag prompts offer and read tags (decision 118). */

export interface TagCount {
  tag: string
  count: number
}

/** Each tag as a suggestion, the most used first; its first word is the tag, so `tagFromAnswer` reads it back. */
export function tagChoices(tags: TagCount[]): string[] {
  return [...tags]
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag))
    .map(({ tag, count }) => `#${tag} · ${count} ${count === 1 ? 'note' : 'notes'}`)
}

/** The tag in a typed answer or a chosen suggestion, with or without its `#`. */
export function tagFromAnswer(answer: string | null): string | null {
  const tag = (answer ?? '').trim().split(/\s/)[0].replace(/^#/, '')
  return tag || null
}

const TAG_RE = new RegExp(`^${TAG_NAME}$`, 'u')
const TAG_CHARS_RE = new RegExp(`^[${TAG_CHARS}]+$`, 'u')

/**
 * Why a tag's new name, as typed, is no tag, or null when it is one. The rename took a name's first word, so `my work`
 * wrote `#my`, and wrote `#2026`, which no note reads as a tag, so the tag was gone (third audit, files-search 1).
 */
export function newTagProblem(typed: string): string | null {
  const name = typed.trim().replace(/^#/, '')
  if (!name) return 'A tag needs a name.'
  if (/\s/.test(name)) return `A tag takes no spaces, as ${name.split(/\s+/).join('-')}.`
  if (!TAG_CHARS_RE.test(name)) return 'A tag holds only letters, digits, “_”, “-” and “/”.'
  return TAG_RE.test(name) ? null : `A tag needs a letter: #${name} is read as a number, not a tag.`
}
