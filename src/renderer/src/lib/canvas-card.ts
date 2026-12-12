/**
 * What a canvas card for a file shows. A card names a note or any other file of the vault, as Obsidian's canvases
 * hold pictures and PDFs as cards too. Every card was taken for a note, so a picture's said "This note is no longer
 * in the vault." and would not open (decision 316).
 */
import { embedKind, toProtocolUrl } from '@shared/attachments'

export type FileCard = { kind: 'note' } | { kind: 'picture'; name: string; src: string } | { kind: 'file'; name: string }

export function fileCard(file: string): FileCard {
  // A card keeps its heading in a field of its own, so a `#` or `?` in its file is part of the name, which a link
  // would have cut there.
  const kind = embedKind(file.replace(/[?#]/g, '_'))
  if (kind === 'note') return { kind: 'note' }
  const name = file.slice(file.lastIndexOf('/') + 1)
  return kind === 'image' ? { kind: 'picture', name, src: toProtocolUrl(file) } : { kind: 'file', name }
}
