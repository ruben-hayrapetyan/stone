import { isDocTarget, useStone } from './store'
import { parseRecent, remember } from './lib/recent-list'
import { movedFavorites } from './lib/retarget'

/**
 * The commands run from the palette and the notes opened, most recent first,
 * kept in local storage. Notes are kept per vault, since a path means nothing
 * in another one. Storage can be unavailable or full; the lists are then
 * simply empty, never an error.
 */
const COMMANDS_KEY = 'stone.recentCommands'
const notesKey = (vault: string): string => `stone.recentNotes:${vault}`

function read(key: string): string[] {
  try {
    return parseRecent(localStorage.getItem(key))
  } catch {
    return []
  }
}

function write(key: string, list: string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(list))
  } catch {
    // Not remembered this time; nothing depends on it.
  }
}

export function recentCommands(): string[] {
  return read(COMMANDS_KEY)
}

export function commandUsed(id: string): void {
  write(COMMANDS_KEY, remember(recentCommands(), id))
}

export function recentNotes(): string[] {
  const vault = useStone.getState().vaultPath
  return vault ? read(notesKey(vault)) : []
}

/**
 * Each recent note under its new path after a rename or a move, as tabs and favourites follow it. Left at the old
 * path, which names nothing, a renamed note dropped out of Quick Open's and the start page's lists (decision 448).
 */
export function recentNotesMoved(move: (relPath: string) => string): void {
  const vault = useStone.getState().vaultPath
  if (!vault) return
  const moved = movedFavorites(read(notesKey(vault)), move)
  if (moved) write(notesKey(vault), moved)
}

/** Record each note as it comes to the front; returns the unsubscribe. */
export function rememberOpenedNotes(): () => void {
  return useStone.subscribe((state, previous) => {
    const relPath = state.activeRelPath
    if (!relPath || relPath === previous.activeRelPath || isDocTarget(relPath) || !state.vaultPath) return
    write(notesKey(state.vaultPath), remember(read(notesKey(state.vaultPath)), relPath))
  })
}
