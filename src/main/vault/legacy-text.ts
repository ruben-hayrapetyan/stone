/**
 * Notes not saved as UTF-8 (decision 481). Older Windows tools saved text as Windows-1252, in which "Café" ends in a
 * byte that is no UTF-8: read as UTF-8 it is "Caf�", and once written back the � is in the file for good.
 */
import { isUtf8 } from 'node:buffer'
import { TextDecoder } from 'node:util'

export function isUtf8Text(bytes: Uint8Array): boolean {
  return isUtf8(bytes)
}

/** A note's text in an older encoding: UTF-16 when it begins with that byte order mark, Windows-1252 otherwise. */
export function decodeLegacy(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  return new TextDecoder('windows-1252').decode(bytes)
}

// A page names its charset in its head, `<meta charset=…>` or `content="text/html; charset=…"`, as a browser reads it.
const DECLARED_CHARSET_RE = /<meta[^>]*?charset\s*=\s*["']?\s*([\w-]+)/i

function declaredDecoder(page: Uint8Array): TextDecoder | null {
  const label = DECLARED_CHARSET_RE.exec(new TextDecoder('windows-1252').decode(page.subarray(0, 1024)))?.[1]
  try {
    return label ? new TextDecoder(label) : null
  } catch {
    // A charset no decoder knows: read as if none were named.
    return null
  }
}

/**
 * A file brought in by an import, as text: UTF-16 by its byte order mark, a page in the charset its head names, and
 * otherwise UTF-8 when it is, Windows-1252 when not. Every file was read as UTF-8, and written into the vault so, the
 * letters were gone for good (third audit, import 3). A UTF-8 file's own byte order mark is kept, as before.
 */
export function importedText(bytes: Uint8Array, page: boolean): string {
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) return decodeLegacy(bytes)
  const declared = page ? declaredDecoder(bytes) : null
  if (declared) return declared.decode(bytes)
  return isUtf8(bytes) ? new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes) : decodeLegacy(bytes)
}

export function notUtf8Message(name: string): string {
  return (
    `“${name}” is not saved as UTF-8, so Stone leaves it as it is rather than lose its letters. ` +
    'Open it and choose Convert to UTF-8 to edit it.'
  )
}
