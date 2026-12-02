import { isDocTarget, useStone } from './store'
import { parseRecent, remember } from './lib/recent-list'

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

/** Record each note as it comes to the front; returns the unsubscribe. */
export function rememberOpenedNotes(): () => void {
  return useStone.subscribe((state, previous) => {
    const relPath = state.activeRelPath
    if (!relPath || relPath === previous.activeRelPath || isDocTarget(relPath) || !state.vaultPath) return
    write(notesKey(state.vaultPath), remember(read(notesKey(state.vaultPath)), relPath))
  })
}
