import { codeBlocks } from './code-format'
import { languageIdOf } from './lsp-docs'

/**
 * Edits a language server sends for a rename, a fix or formatting
 * (PROGRESS.md decision 100), and where they may go. A note is shown to its
 * server as a copy beside it (`Note.md.py`) with everything but that
 * language's blocks blanked out, so an edit to that copy is kept only where it
 * falls inside one of those blocks. Files outside the vault are never changed.
 */

export interface LspPosition {
  line: number
  character: number
}

export interface LspRange {
  start: LspPosition
  end: LspPosition
}

export interface LspTextEdit {
  range: LspRange
  newText: string
}

type DocumentChange = { textDocument: { uri: string; version?: number | null }; edits: LspTextEdit[] } | { kind: string; uri?: string }

export interface WorkspaceEdit {
  changes?: Record<string, LspTextEdit[]>
  documentChanges?: DocumentChange[]
}

/** A note's target names its `part` when the server's document was one of its blocks (decision 514). */
export type EditTarget =
  | { kind: 'note'; notePath: string; part?: number }
  | { kind: 'file'; relPath: string }
  | { kind: 'outside'; path: string }

export function fileUriPath(uri: string): string | null {
  if (!uri.startsWith('file://')) return null
  const path = decodeURIComponent(uri.slice('file://'.length))
  return /^\/[A-Za-z]:/.test(path) ? path.slice(1) : path
}

/** Whether a path is a note's copy, another file in the vault, or somewhere else. */
export function targetOfPath(absPath: string, vaultPath: string): EditTarget {
  const root = vaultPath.replace(/\/+$/, '') + '/'
  if (!absPath.startsWith(root)) return { kind: 'outside', path: absPath }
  const relPath = absPath.slice(root.length)
  const copy = /^(.*\.md)(?:\.(\d+))?\.[^./]+$/.exec(relPath)
  if (!copy) return { kind: 'file', relPath }
  return copy[2] ? { kind: 'note', notePath: copy[1], part: Number(copy[2]) } : { kind: 'note', notePath: copy[1] }
}

/** The text edits by document; creating, renaming or deleting a file is counted, not done. */
export function workspaceEdits(edit: WorkspaceEdit | null): { files: { uri: string; edits: LspTextEdit[] }[]; skipped: number } {
  const byUri = new Map<string, LspTextEdit[]>()
  const add = (uri: string, edits: LspTextEdit[]): void => void byUri.set(uri, [...(byUri.get(uri) ?? []), ...edits])
  let skipped = 0
  for (const [uri, edits] of Object.entries(edit?.changes ?? {})) add(uri, edits)
  for (const change of edit?.documentChanges ?? []) {
    if ('textDocument' in change) add(change.textDocument.uri, change.edits)
    else skipped++
  }
  return { files: [...byUri].map(([uri, edits]) => ({ uri, edits })), skipped }
}

function offsetAt(lines: string[], starts: number[], position: LspPosition): number {
  if (position.line >= lines.length) return starts[lines.length - 1] + lines[lines.length - 1].length
  return starts[position.line] + Math.min(position.character, lines[position.line].length)
}

/** The edits as changes at offsets into the text, first to last; inserts at one point keep their order. */
export function textChanges(text: string, edits: LspTextEdit[]): { from: number; to: number; insert: string }[] {
  const lines = text.split('\n')
  const starts: number[] = []
  let at = 0
  for (const line of lines) {
    starts.push(at)
    at += line.length + 1
  }
  return edits
    .map((edit, order) => ({ from: offsetAt(lines, starts, edit.range.start), to: offsetAt(lines, starts, edit.range.end), insert: edit.newText, order }))
    .sort((a, b) => a.from - b.from || a.order - b.order)
    .map(({ from, to, insert }) => ({ from, to, insert }))
}

/** The text with every edit made, each against the text as the server saw it. */
export function applyTextEdits(text: string, edits: LspTextEdit[]): string {
  let out = ''
  let at = 0
  for (const change of textChanges(text, edits)) {
    out += text.slice(at, change.from) + change.insert
    at = change.to
  }
  return out + text.slice(at)
}

/** The edits that fall inside the note's blocks of the language, and how many did not. */
export function insideBlocks(note: string, langId: string, edits: LspTextEdit[]): { kept: LspTextEdit[]; outside: number } {
  const blocks = codeBlocks(note.split('\n')).filter((block) => languageIdOf(block.lang) === langId)
  const fits = ({ range: { start, end } }: LspTextEdit): boolean =>
    blocks.some(
      (block) =>
        start.line > block.start &&
        (end.line < block.end || (end.line === block.end && end.character === 0))
    )
  const kept = edits.filter(fits)
  return { kept, outside: edits.length - kept.length }
}

export interface ChangeCounts {
  places: number
  files: number
  outsideVault?: number
  outsideBlocks?: number
  stale?: number
  skipped?: number
}

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

export function changeReport(counts: ChangeCounts): string {
  const left = [
    counts.outsideVault ? count(counts.outsideVault, 'file outside the vault', 'files outside the vault') : '',
    counts.outsideBlocks ? count(counts.outsideBlocks, 'change outside code blocks', 'changes outside code blocks') : '',
    counts.stale ? count(counts.stale, 'note that changed since', 'notes that changed since') : '',
    counts.skipped ? count(counts.skipped, 'file to create, rename or delete', 'files to create, rename or delete') : ''
  ].filter(Boolean)
  const done =
    counts.places === 0
      ? left.length ? 'Nothing was changed.' : 'Nothing to change.'
      : `Changed ${count(counts.places, 'place', 'places')}${counts.files > 1 ? ` in ${counts.files} files` : ''}.`
  return left.length ? `${done} Left out: ${left.join(', ')}.` : done
}

/** One document's edits, with the text the server saw when it made them, to tell if it has changed since. */
export interface LspFileEdit {
  target: EditTarget
  edits: LspTextEdit[]
  seen: string | null
}

export interface LspEdits {
  files: LspFileEdit[]
  /** Files the server wanted created, renamed or deleted, which Stone does not do. */
  skipped: number
}

/** A place a server pointed to, with its line, and for a file that is not a note the lines around it. */
export interface LspPlace {
  target: EditTarget
  line: number
  character: number
  text: string
  context: { first: number; lines: string[] } | null
}
