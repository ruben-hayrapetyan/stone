import { docText } from '@shared/lsp-docs'
import { applyTextEdits, fileUriPath, insideBlocks, targetOfPath, workspaceEdits, type EditTarget, type LspEdits, type LspFileEdit, type LspPlace, type WorkspaceEdit } from '@shared/lsp-edits'
import type { LspLocation } from '@shared/lsp-replies'

/**
 * Where a language server's edits go, and making them in files other than the
 * note being edited (PROGRESS.md decision 100): another note only inside its
 * blocks of the language and only if it still holds what the server saw, a
 * plain file in the vault as the server asked, and nothing outside the vault.
 */

export function fileEditsOf(edit: WorkspaceEdit | null, vaultPath: string, seenOf: (uri: string) => string | null): LspEdits {
  const { files, skipped } = workspaceEdits(edit)
  return {
    files: files.map(({ uri, edits }) => {
      const absPath = fileUriPath(uri)
      const target: EditTarget = absPath === null ? { kind: 'outside', path: uri } : targetOfPath(absPath, vaultPath)
      return { target, edits, seen: seenOf(uri) }
    }),
    skipped
  }
}

/** How many places a list shows at most; past this a name is too common for a list to help. */
const MAX_PLACES = 500
/** Lines shown above a definition in a file that is not a note; the peek shows this many in all. */
const CONTEXT_ABOVE = 2
const CONTEXT_LINES = 15

/** The places a server pointed to, each with its line, and the lines around it for a file that is not a note. */
export async function placesOf(locations: LspLocation[], vaultPath: string, textOf: (uri: string) => Promise<string | null>): Promise<LspPlace[]> {
  const texts = new Map<string, string[] | null>()
  const places: LspPlace[] = []
  for (const { uri, range } of locations.slice(0, MAX_PLACES)) {
    const absPath = fileUriPath(uri)
    if (!texts.has(uri)) texts.set(uri, (await textOf(uri))?.split('\n') ?? null)
    const lines = texts.get(uri)
    if (absPath === null || !lines) continue
    const target = targetOfPath(absPath, vaultPath)
    const { line, character } = range.start
    const first = Math.max(0, line - CONTEXT_ABOVE)
    places.push({
      target,
      line,
      character,
      text: lines[line] ?? '',
      context: target.kind === 'note' ? null : { first, lines: lines.slice(first, first + CONTEXT_LINES) }
    })
  }
  return places
}

export interface FileAccess {
  read: (target: EditTarget) => Promise<string | null>
  write: (target: EditTarget, text: string) => Promise<void>
}

export async function applyElsewhere(files: LspFileEdit[], langId: string, io: FileAccess) {
  const counts = { places: 0, files: 0, outsideVault: 0, outsideBlocks: 0, stale: 0 }
  for (const file of files) {
    if (file.target.kind === 'outside') {
      counts.outsideVault++
      continue
    }
    const text = await io.read(file.target)
    const isNote = file.target.kind === 'note'
    const part = file.target.kind === 'note' ? (file.target.part ?? null) : null
    if (text === null || (file.seen !== null && (isNote ? docText(text, langId, part) : text) !== file.seen)) {
      counts.stale++
      continue
    }
    const { kept, outside } = isNote ? insideBlocks(text, langId, file.edits) : { kept: file.edits, outside: 0 }
    counts.outsideBlocks += outside
    if (kept.length === 0) continue
    await io.write(file.target, applyTextEdits(text, kept))
    counts.places += kept.length
    counts.files++
  }
  return counts
}
