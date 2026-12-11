/**
 * The Versions panel's words (decision 170). A small note's size read "0.0 kB", one version was "1 earlier
 * versions", and the list and the comparison bar named the same version in two formats.
 */

const KB = 1024
const MB = 1024 * 1024

export function sizeText(bytes: number): string {
  if (bytes < KB) return bytes === 1 ? '1 byte' : `${bytes} bytes`
  if (bytes < MB) return `${(bytes / KB).toFixed(1)} kB`
  return `${(bytes / MB).toFixed(1)} MB`
}

export function versionsHeading(count: number): string {
  return count === 1 ? '1 earlier version' : `${count} earlier versions`
}

/** "4 Dec, 14:02", short enough for the comparison bar; the year too for a version from another year. */
export function versionLabel(savedAt: number, now: number): string {
  const sameYear = new Date(savedAt).getFullYear() === new Date(now).getFullYear()
  return new Date(savedAt).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
    hour: '2-digit',
    minute: '2-digit'
  })
}
