/**
 * A picture a clipped or imported page holds in its address, `data:image/png;base64,…`, written to the attachments
 * folder and linked, as a pasted picture is (decision 499). It came into the note as written, so a 2 MB picture was
 * a 2 MB line. A small one, an icon or a spacer, stays where it is. One in a code block is the code's own, and stays as
 * written: a note teaching inline pictures had its example taken out of its code (decision 599).
 */

import { markdownPath } from './markdown-link'
import { proseLines } from './visible-text'

/** Pictures smaller than this many bytes stay in the note: an icon is not worth a file. */
export const SMALLEST_FILE = 1024

// Its words, which may hold escaped brackets; its kind, with any parameters, as `;charset=utf-8`; and its base64, which
// a page may wrap, the breaks written as `%0A`. Each of the three had kept a picture in the note (third audit, import 16).
const DATA_PICTURE = new RegExp(
  String.raw`!\[((?:\\.|[^\]\\\n])*)\]\(<?data:image\/([a-z0-9.+-]+)(?:;[a-z0-9-]+=[^;,)>\s]*)*;base64,` +
    String.raw`((?:[A-Za-z0-9+/=]|%0[AD]|%09|%20)+)>?\)`,
  'gi'
)
const ENCODED_SPACE = /%[0-9A-F]{2}/gi
const EXTENSIONS: Record<string, string> = { jpeg: 'jpg', 'svg+xml': 'svg' }

/** Writes a picture's bytes, given as base64, under a name like the one given, and says where it went. */
export type PictureWriter = (base64: string, name: string) => Promise<string>

/** The note with each of its large `data:` pictures written by `write` and linked where it went. */
export async function picturesAsFiles(markdown: string, write: PictureWriter): Promise<string> {
  // A picture's address holds no line break, so the note is read a line at a time, and its code left out.
  const lines = markdown.split('\n')
  const prose = proseLines(lines)
  const written = new Map<string, string>()
  for (const line of lines.filter((_, n) => prose[n])) {
    for (const [, alt, type, wrapped] of line.matchAll(DATA_PICTURE)) {
      const extension = extensionOf(type)
      const base64 = wrapped.replace(ENCODED_SPACE, '')
      if (decodedSize(base64) < SMALLEST_FILE || !extension || written.has(base64)) continue
      const name = alt.replace(/\\(.)/g, '$1').trim() || 'picture'
      written.set(base64, await write(base64, `${name}.${extension}`))
    }
  }
  const linked = (line: string): string =>
    line.replace(DATA_PICTURE, (whole, alt: string, _type: string, wrapped: string) => {
      const place = written.get(wrapped.replace(ENCODED_SPACE, ''))
      return place === undefined ? whole : `![${alt}](${markdownPath(place)})`
    })
  return lines.map((line, n) => (prose[n] ? linked(line) : line)).join('\n')
}

// A whole address: a picture's kind, any parameters, and its base64.
const PICTURE_ADDRESS = /^data:image\/([a-z0-9.+-]+)(?:;[a-z0-9-]+=[^;,]*)*;base64,([A-Za-z0-9+/=]+)$/i

/**
 * The picture a `data:` address holds, as base64 and the extension a file of it takes, or null for an address that
 * holds no picture as base64: what a block drew is saved from its address (decision 688).
 */
export function pictureInAddress(address: string): { base64: string; extension: string } | null {
  const found = PICTURE_ADDRESS.exec(address)
  const extension = found && extensionOf(found[1])
  return found && extension ? { base64: found[2], extension } : null
}

/** The file extension for a picture's kind, or null for a kind no file is named by. */
function extensionOf(type: string): string | null {
  const kind = type.toLowerCase()
  return EXTENSIONS[kind] ?? (/^[a-z0-9]+$/.test(kind) ? kind : null)
}

function decodedSize(base64: string): number {
  return Math.floor((base64.length * 3) / 4) - (base64.match(/=+$/)?.[0].length ?? 0)
}
