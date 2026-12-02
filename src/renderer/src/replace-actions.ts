import type { ReplaceChange, SearchMatch } from '@shared/types'
import { useStone } from './store'
import { describeError } from './lib/errors'

/**
 * Replacing one match, or one note's matches, from the search view. Each
 * offers Undo, as Replace all does, and the results are searched again so the
 * list shows what is left.
 */

async function afterReplace(changes: ReplaceChange[], said: string): Promise<void> {
  const store = useStone.getState()
  const undo = async (): Promise<void> => {
    await window.stone.search.undoReplace(changes)
    await useStone.getState().refreshVault()
    await useStone.getState().runSearch(useStone.getState().searchQuery)
  }
  store.toast(said, 'success', changes.length > 0 ? { label: 'Undo', run: () => void undo().catch((err) => store.toast(describeError(err), 'error')) } : undefined)
  await store.refreshVault()
  await store.runSearch(store.searchQuery)
}

export async function replaceOneMatch(relPath: string, match: SearchMatch, replacement: string): Promise<void> {
  const store = useStone.getState()
  try {
    await store.flushSaves()
    const span = { line: match.line, from: match.from, to: match.to, matched: match.matched }
    const change = await window.stone.search.replaceOne(relPath, span, store.searchQuery, replacement, store.searchOptions)
    if (!change) {
      store.toast('That line has changed since the search, so it was left alone.', 'info')
      await store.runSearch(store.searchQuery)
      return
    }
    await afterReplace([change], 'Replaced 1 match.')
  } catch (err) {
    store.toast(describeError(err), 'error')
  }
}

export async function replaceInOneNote(relPath: string, replacement: string): Promise<void> {
  const store = useStone.getState()
  try {
    await store.flushSaves()
    const result = await window.stone.search.replaceInNote(relPath, store.searchQuery, replacement, store.searchOptions)
    await afterReplace(result.changes, `Replaced ${result.replacements} match${result.replacements === 1 ? '' : 'es'} in this note.`)
  } catch (err) {
    store.toast(describeError(err), 'error')
  }
}
