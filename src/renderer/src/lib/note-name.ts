/**
 * Checking the name typed for a new note or folder before anything is written.
 *
 * New notes used to be written at once as Untitled.md, Untitled 2.md and so on,
 * and named afterwards by a rename, if at all. A note is now named first, so
 * these rules say what a name may be, in words the dialog can show.
 */

import { forbiddenCharacter, MAX_NAME_BYTES, MAX_NAME_LENGTH, nameBytes } from '@shared/file-names'

const CONTROL = /[\u0000-\u001f\u007f]/

/** Why a character has no place in a name, for the ones links read as their own. */
const LINK_MEANING: Record<string, string> = {
  '#': '#: a link uses it to point at a heading.',
  '^': '^: a link uses it to point at a block.',
  '[': '[ or ]: links are written between [[ and ]].',
  ']': '[ or ]: links are written between [[ and ]].'
}

/** The name as it will be used: trimmed, runs of spaces as one, without a typed `.md`, which is added for you. */
export function cleanNoteName(raw: string): string {
  return collapse(raw).replace(/\.md$/i, '').trim()
}

/** A board's name as it will be used: as a note's, without a typed `.canvas` (decision 581). */
export function cleanBoardName(raw: string): string {
  return collapse(raw).replace(/\.canvas$/i, '').trim()
}

function collapse(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim()
}

/** What no file or folder name may be, in words for the person typing it. */
function nameRuleBroken(raw: string, name: string, kind: 'note' | 'board' | 'folder'): string | null {
  // Looked for before spaces are collapsed, which would turn a tab into a space.
  if (CONTROL.test(raw)) return 'A name can’t contain control characters.'
  if (name === '') return `A ${kind} needs a name.`
  if (/[\\/]/.test(name)) return 'A name can’t contain / or \\.'
  const forbidden = forbiddenCharacter(name)
  if (forbidden) return `A name can’t contain ${LINK_MEANING[forbidden] ?? forbidden}`
  const hidden = kind === 'folder' ? 'folder' : 'file'
  if (name.startsWith('.')) return `A name can’t start with a dot: the ${hidden} would be hidden.`
  if (name.length > MAX_NAME_LENGTH) return `That name is too long; keep it to ${MAX_NAME_LENGTH} characters.`
  if (nameBytes(name) > MAX_NAME_BYTES) return 'That name is too long for a file; keep it shorter.'
  return null
}

/** Why a name can't be used, or null when it can. `taken` are the names already in the target folder. */
export function noteNameProblem(raw: string, taken: string[]): string | null {
  const name = cleanNoteName(raw)
  const clash = taken.find((existing) => existing.toLowerCase() === name.toLowerCase())
  return nameRuleBroken(raw, name, 'note') ?? (clash === undefined ? null : `There’s already a note called “${clash}” here.`)
}

/** The same for a board; `taken` are the boards already in the folder, by name (decision 581). */
export function boardNameProblem(raw: string, taken: string[]): string | null {
  const name = cleanBoardName(raw)
  const clash = taken.find((existing) => existing.toLowerCase() === name.toLowerCase())
  const clashed = clash === undefined ? null : `There’s already a board called “${clash}” here.`
  return nameRuleBroken(raw, name, 'board') ?? clashed
}

/** The same for a new folder; `.md` is part of a folder's name, not an extension to drop. */
export function folderNameProblem(raw: string, taken: string[]): string | null {
  const name = collapse(raw)
  const clash = taken.find((existing) => existing.toLowerCase() === name.toLowerCase())
  return nameRuleBroken(raw, name, 'folder') ?? (clash === undefined ? null : `There’s already a folder called “${clash}” here.`)
}

/**
 * What a name box in the tree does when Enter is pressed or focus leaves it.
 * As in VS Code: Enter on a good name creates, on a bad one keeps asking, on
 * an empty box gives up; leaving creates a good name and drops anything else.
 */
export function inlineOutcome(raw: string, problem: string | null, how: 'enter' | 'leave'): 'create' | 'stay' | 'cancel' {
  if (raw.trim() === '') return 'cancel'
  if (problem === null) return 'create'
  return how === 'enter' ? 'stay' : 'cancel'
}

/** The same for renaming in the tree, where leaving the name as it was is not a rename. */
export function renameOutcome(raw: string, current: string, problem: string | null, how: 'enter' | 'leave'): 'rename' | 'stay' | 'cancel' {
  if (raw.trim() === current.trim()) return 'cancel'
  const outcome = inlineOutcome(raw, problem, how)
  return outcome === 'create' ? 'rename' : outcome
}

/** The names taken in a folder, besides the one being renamed: keeping it, or changing its case, is no clash. */
export function takenBesides(taken: string[], current: string): string[] {
  return taken.filter((name) => name !== current)
}

/** The folders directly inside a folder ('' for the vault root), by name. */
export function foldersIn(folderPaths: string[], parent: string): string[] {
  const prefix = parent === '' ? '' : `${parent}/`
  return folderPaths
    .filter((path) => path.startsWith(prefix) && path.length > prefix.length && !path.slice(prefix.length).includes('/'))
    .map((path) => path.slice(prefix.length))
}

/** The names of the notes directly inside a folder ('' for the vault root), without `.md`. */
/** The boards directly in a folder, '' for the root, by name without `.canvas` (decision 581). */
export function boardsIn(boardPaths: string[], folder: string): string[] {
  return namesInFolder(boardPaths, folder).map((name) => name.replace(/\.canvas$/i, ''))
}

export function namesInFolder(relPaths: string[], folder: string): string[] {
  const prefix = folder === '' ? '' : `${folder}/`
  return relPaths
    .filter((relPath) => relPath.startsWith(prefix) && !relPath.slice(prefix.length).includes('/'))
    .map((relPath) => relPath.slice(prefix.length).replace(/\.md$/i, ''))
}
