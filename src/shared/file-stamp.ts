import { toISODate } from './nl-date'

function twoDigits(n: number): string {
  return String(n).padStart(2, '0')
}

/**
 * A moment written into a file's name, such as a pasted picture's. A person reads it, so it is the time on their
 * clock; in UTC a picture pasted on an evening in New York was named for the next day (decision 197). Dashes
 * stand in for colons, which some systems refuse in a name.
 */
export function fileStamp(at: Date): string {
  return `${toISODate(at)}T${twoDigits(at.getHours())}-${twoDigits(at.getMinutes())}-${twoDigits(at.getSeconds())}`
}
