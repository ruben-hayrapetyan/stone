/**
 * Notes not saved as UTF-8 (decision 481). Older Windows tools saved text as Windows-1252, in which "Café" ends in a
 * byte that is no UTF-8: read as UTF-8 it is "Caf�", and once written back the � is in the file for good.
 */
import { isUtf8 } from 'node:buffer'

export function isUtf8Text(bytes: Uint8Array): boolean {
  return isUtf8(bytes)
}

/** A note's text in an older encoding: UTF-16 when it begins with that byte order mark, Windows-1252 otherwise. */
export function decodeLegacy(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes)
  return new TextDecoder('windows-1252').decode(bytes)
}

export function notUtf8Message(name: string): string {
  return (
    `“${name}” is not saved as UTF-8, so Stone leaves it as it is rather than lose its letters. ` +
    'Open it and choose Convert to UTF-8 to edit it.'
  )
}
