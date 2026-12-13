/**
 * A picture a clipped or imported page holds in its address, `data:image/png;base64,…`, written to the attachments
 * folder and linked, as a pasted picture is (decision 499). It came into the note as written, so a 2 MB picture was
 * a 2 MB line. A small one, an icon or a spacer, stays where it is.
 */

import { markdownPath } from './markdown-link'

/** Pictures smaller than this many bytes stay in the note: an icon is not worth a file. */
export const SMALLEST_FILE = 1024

const DATA_PICTURE = /!\[([^\]\n]*)\]\(<?data:image\/([a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)>?\)/gi
const EXTENSIONS: Record<string, string> = { jpeg: 'jpg', 'svg+xml': 'svg' }

/** Writes a picture's bytes, given as base64, under a name like the one given, and says where it went. */
export type PictureWriter = (base64: string, name: string) => Promise<string>

/** The note with each of its large `data:` pictures written by `write` and linked where it went. */
export async function picturesAsFiles(markdown: string, write: PictureWriter): Promise<string> {
  const written = new Map<string, string>()
  for (const [, alt, type, base64] of markdown.matchAll(DATA_PICTURE)) {
    const extension = extensionOf(type)
    if (decodedSize(base64) < SMALLEST_FILE || !extension || written.has(base64)) continue
    written.set(base64, await write(base64, `${alt.trim() || 'picture'}.${extension}`))
  }
  return markdown.replace(DATA_PICTURE, (whole, alt: string, _type: string, base64: string) => {
    const place = written.get(base64)
    return place === undefined ? whole : `![${alt}](${markdownPath(place)})`
  })
}

/** The file extension for a picture's kind, or null for a kind no file is named by. */
function extensionOf(type: string): string | null {
  const kind = type.toLowerCase()
  return EXTENSIONS[kind] ?? (/^[a-z0-9]+$/.test(kind) ? kind : null)
}

function decodedSize(base64: string): number {
  return Math.floor((base64.length * 3) / 4) - (base64.match(/=+$/)?.[0].length ?? 0)
}
