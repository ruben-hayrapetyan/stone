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
