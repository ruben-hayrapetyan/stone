import type { LspDiagnostic } from '@shared/lsp-docs'
import { useStone } from './store'

/**
 * What the language servers have said, outside the store: problems change on
 * every pause in typing, and a store update would re-render the panes for it.
 */

/** By note, then by document: a language's, or one block's of a language with no notebook (decision 514). */
const problems = new Map<string, Map<string, LspDiagnostic[]>>()
const listeners = new Set<() => void>()

export function diagnosticsFor(notePath: string): LspDiagnostic[] {
  return [...(problems.get(notePath)?.values() ?? [])].flat()
}

/** Every note the servers have said something about, for the Problems panel (decision 158). */
export function allDiagnostics(): Map<string, LspDiagnostic[]> {
  return new Map([...problems.keys()].map((notePath) => [notePath, diagnosticsFor(notePath)]))
}

export function subscribeDiagnostics(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Started once from App: problems go to the notes, and a server that is not there is said once. */
export function followLanguageServers(): () => void {
  const offProblems = window.stone.lsp.onDiagnostics(({ notePath, langId, part, items }) => {
    const byDocument = problems.get(notePath) ?? new Map<string, LspDiagnostic[]>()
    byDocument.set(`${langId}#${part ?? ''}`, items)
    problems.set(notePath, byDocument)
    for (const listener of listeners) listener()
  })
  const offMissing = window.stone.lsp.onProblem(({ message }) => {
    useStone.getState().toast(message, 'error')
  })
  return () => {
    offProblems()
    offMissing()
  }
}
