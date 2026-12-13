/**
 * What a canvas card for a file shows. A card names a note or any other file of the vault, as Obsidian's canvases
 * hold pictures and PDFs as cards too. Every card was taken for a note, so a picture's said "This note is no longer
 * in the vault." and would not open (decision 316).
 */
import { embedKind, toProtocolUrl } from '@shared/attachments'
import { nameKey } from '@shared/link-index'

export type FileCard =
  | { kind: 'note' }
  | { kind: 'picture'; name: string; src: string }
  | { kind: 'canvas'; name: string }
  | { kind: 'file'; name: string }

/**
 * The note a card names, found as a link finds one: at its path, or else by its path in another case, and with or
 * without its `.md`. By its exact path alone, a card written `trips/keep` for `Trips/Keep.md`, or left in the old case
 * by a folder renamed outside Stone, said "This note is no longer in the vault." (decision 454).
 */
export function cardNote<Note extends { relPath: string }>(notes: Note[], file: string): Note | undefined {
  const relPath = /\.md$/i.test(file) ? file : `${file}.md`
  const key = nameKey(relPath)
  return notes.find((note) => note.relPath === relPath) ?? notes.find((note) => nameKey(note.relPath) === key)
}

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
