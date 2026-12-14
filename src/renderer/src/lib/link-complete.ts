import type { BlockAnchor, Heading } from '@shared/types'

/**
 * What accepting a `[[link]]` suggestion writes. Typing `[[` closes the link at
 * once, and accepting used to leave the caret before that `]]`, so the next
 * words went inside the link and Enter split it across two lines.
 */
export function linkInsertion(label: string, textAfter: string): { insert: string; caret: number } {
  const closing = textAfter.startsWith(']]') ? '' : textAfter.startsWith(']') ? ']' : ']]'
  return { insert: `${label}${closing}`, caret: label.length + 2 }
}

/**
 * The heading or block being typed in a `[[link`, from the text after its `[[`: the note's name (empty for this
 * note), and where the part after `#`, or `#^` for a block, starts. Null while the name is typed or once an alias is.
 * After `#` the `[[` list offered the vault's tags, so Enter wrote a heading no note had (third audit, editor 14).
 */
export function linkSectionTyped(inner: string): { name: string; kind: 'heading' | 'block'; at: number } | null {
  const hash = inner.indexOf('#')
  if (hash < 0 || inner.includes('|')) return null
  const block = inner[hash + 1] === '^'
  return { name: inner.slice(0, hash), kind: block ? 'block' : 'heading', at: hash + (block ? 2 : 1) }
}

const BLOCK_WORDS = 60

/** What `[[Note#` offers: its headings, written as they read, or its blocks by id with their words beside them. */
export function sectionOptions(
  note: { headings: Heading[]; blocks: BlockAnchor[] },
  kind: 'heading' | 'block'
): { label: string; detail: string; insert: string }[] {
  if (kind === 'heading') {
    return note.headings.map((heading) => ({ label: heading.text, detail: `H${heading.level}`, insert: heading.text }))
  }
  return note.blocks.map((block) => ({
    label: block.id,
    detail: block.text.length > BLOCK_WORDS ? `${block.text.slice(0, BLOCK_WORDS).trimEnd()}…` : block.text,
    insert: block.id
  }))
}

/** Whether a `[[link` is open before the caret, where a `#` starts a heading, not a tag. */
export function insideOpenLink(before: string): boolean {
  return /\[\[[^\]]*$/.test(before)
}
