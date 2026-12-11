/**
 * A file's size in words, the same in the Versions panel, the trash and the library (decisions 170 and 178).
 * Below a kilobyte it is bytes: a small note read "0.0 kB" in one place and "0 KB" in another.
 */

const KB = 1024
const MB = 1024 * 1024

export function sizeText(bytes: number): string {
  if (bytes < KB) return bytes === 1 ? '1 byte' : `${bytes} bytes`
  if (bytes < MB) return `${(bytes / KB).toFixed(1)} kB`
  return `${(bytes / MB).toFixed(1)} MB`
}
