/**
 * What a canvas card for a file shows. A card names a note or any other file of the vault, as Obsidian's canvases
 * hold pictures and PDFs as cards too. Every card was taken for a note, so a picture's said "This note is no longer
 * in the vault." and would not open (decision 316).
 */
import { embedKind, toProtocolUrl } from '@shared/attachments'

export type FileCard =
  | { kind: 'note' }
  | { kind: 'picture'; name: string; src: string }
  | { kind: 'canvas'; name: string }
  | { kind: 'file'; name: string }

export function fileCard(file: string): FileCard {
  // A card keeps its heading in a field of its own, so a `#` or `?` in its file is part of the name, which a link
  // would have cut there.
  const kind = embedKind(file.replace(/[?#]/g, '_'))
  if (kind === 'note') return { kind: 'note' }
  const name = file.slice(file.lastIndexOf('/') + 1)
  if (kind === 'image') return { kind: 'picture', name, src: toProtocolUrl(file) }
  // Another canvas opens in the canvas view; it was handed to the system's app, which is Obsidian or nothing
  // (decision 321).
  return /\.canvas$/i.test(file) ? { kind: 'canvas', name } : { kind: 'file', name }
}

/**
 * The link a card for part of a note stands for, `Plan#Part two`, or null for a card of the whole note. The part was
 * ignored, so such a card showed the note's opening words and opened it at its top (decision 317).
 */
export function cardTarget(file: string, subpath: string | undefined): string | null {
  if (!subpath || !subpath.replace(/^#/, '')) return null
  return `${file.replace(/\.md$/i, '')}${subpath}`
}

/**
 * Whether a card's text can scroll further the way the wheel turns, for the wheel to scroll it rather than the board:
 * a long card showed its first lines, and nothing reached the rest short of resizing it (decision 587). At either end,
 * and for text that fits, the board pans as before.
 */
export function scrollsFurther(
  box: { scrollTop: number; scrollHeight: number; clientHeight: number },
  deltaY: number
): boolean {
  if (deltaY > 0) return box.scrollTop + box.clientHeight < box.scrollHeight - 1
  if (deltaY < 0) return box.scrollTop > 0
  return false
}
