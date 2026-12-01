/**
 * Checking the name typed for a new note before anything is written.
 *
 * New notes used to be written at once as Untitled.md, Untitled 2.md and so on,
 * and named afterwards by a rename, if at all. A note is now named first, so
 * these rules say what a name may be, in words the dialog can show.
 */

const MAX_LENGTH = 200
const FORBIDDEN = /[<>:"|?*]/
const CONTROL = /[\u0000-\u001f\u007f]/

/** The name as it will be used: trimmed, without a typed `.md`, which is added for you. */
export function cleanNoteName(raw: string): string {
  return raw.trim().replace(/\.md$/i, '').trim()
}

/** Why a name can't be used, or null when it can. `taken` are the names already in the target folder. */
export function noteNameProblem(raw: string, taken: string[]): string | null {
  const name = cleanNoteName(raw)
  if (name === '') return 'A note needs a name.'
  if (/[\\/]/.test(name)) return 'A name can’t contain / or \\.'
  if (CONTROL.test(name)) return 'A name can’t contain control characters.'
  const forbidden = FORBIDDEN.exec(name)
  if (forbidden) return `A name can’t contain ${forbidden[0]}`
  if (name.startsWith('.')) return 'A name can’t start with a dot: the file would be hidden.'
  if (name.length > MAX_LENGTH) return `That name is too long; keep it under ${MAX_LENGTH} characters.`
  const clash = taken.find((existing) => existing.toLowerCase() === name.toLowerCase())
  if (clash !== undefined) return `There’s already a note called “${clash}” here.`
  return null
}

/** The names of the notes directly inside a folder ('' for the vault root), without `.md`. */
export function namesInFolder(relPaths: string[], folder: string): string[] {
  const prefix = folder === '' ? '' : `${folder}/`
  return relPaths
    .filter((relPath) => relPath.startsWith(prefix) && !relPath.slice(prefix.length).includes('/'))
    .map((relPath) => relPath.slice(prefix.length).replace(/\.md$/i, ''))
}
