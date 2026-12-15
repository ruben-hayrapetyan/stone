import { mergeNoteProblems, problemLookup, serverProblems, type NoteProblems, type Problem, type ProblemLookup } from '@shared/problems'
import type { NoteMeta, SavedView } from '@shared/types'
import { allDiagnostics, subscribeDiagnostics } from './lsp-state'
import { useStone } from './store'

/**
 * The vault's problems, outside the store: open editors recheck their note on
 * every pause in typing, and a store update would re-render the panes for it.
 * Main's list covers every note as last saved; an open editor's own list
 * replaces it for that note. What the language servers say is added to both.
 */

let indexed: NoteProblems[] = []
const live = new Map<string, Problem[]>()
let merged: NoteProblems[] = []
const listeners = new Set<() => void>()

function publish(): void {
  const server = new Map([...allDiagnostics()].map(([notePath, items]) => [notePath, serverProblems(items)]))
  merged = mergeNoteProblems(indexed, live, server)
  for (const listener of listeners) listener()
}

export const problemsSnapshot = (): NoteProblems[] => merged

export function subscribeProblems(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function problemsIn(relPath: string): Problem[] {
  return merged.find((note) => note.relPath === relPath)?.problems ?? []
}

export function setLiveProblems(relPath: string, problems: Problem[]): void {
  if (JSON.stringify(live.get(relPath)) === JSON.stringify(problems)) return
  live.set(relPath, problems)
  publish()
}

export function dropLiveProblems(relPath: string): void {
  if (live.delete(relPath)) publish()
}

export const viewNames = (views: SavedView[]): string[] => views.flatMap((view) => [view.name, view.id])

let cached: { notes: NoteMeta[]; views: SavedView[]; lookup: ProblemLookup } | null = null

/** Links checked against the notes the store has now; rebuilt only when they change. */
export function currentLookup(): ProblemLookup {
  const { notes, settings } = useStone.getState()
  const views = settings?.savedViews ?? []
  if (!cached || cached.notes !== notes || cached.views !== views) {
    cached = { notes, views, lookup: problemLookup(notes, viewNames(views)) }
  }
  return cached.lookup
}

async function refresh(): Promise<void> {
  try {
    indexed = await window.stone.notes.problems(viewNames(useStone.getState().settings?.savedViews ?? []))
    publish()
  } catch {
    // No vault open yet; the next vault event asks again.
  }
}

/** Started once from App: main's list is read again shortly after the vault or the saved views change. */
export function followProblems(): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null
  const soon = (): void => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(() => void refresh(), 300)
  }
  void refresh()
  const offVault = window.stone.vault.onEvent(soon)
  const offServers = subscribeDiagnostics(publish)
  const offViews = useStone.subscribe((state, before) => {
    if (state.settings?.savedViews !== before.settings?.savedViews || state.vaultPath !== before.vaultPath) soon()
  })
  return () => {
    if (timer) clearTimeout(timer)
    offVault()
    offServers()
    offViews()
  }
}
