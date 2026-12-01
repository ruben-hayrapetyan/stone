import { isDocTarget, useStone } from './store'
import { layoutToRestore, layoutToSave } from './lib/workspace'

/**
 * Keeps the open tabs and splits of this window's vault in the settings
 * folder (main's `layouts.ts`), and brings them back when the vault opens
 * again: on relaunch, and on switching vaults, which reloads the window.
 */

let restoredIds = 0
const newId = (prefix: string): string => `${prefix}-restored-${++restoredIds}`

/** Put back what was open, unless something has been opened already. */
export async function restoreWorkspace(): Promise<void> {
  const saved = await window.stone.layout.get().catch(() => null)
  const { vaultPath, notes, panes } = useStone.getState()
  if (!vaultPath || panes.some((pane) => pane.tabs.length > 0)) return
  const known = new Set(notes.map((note) => note.relPath))
  const restored = layoutToRestore(saved, (relPath) => known.has(relPath) || isDocTarget(relPath), newId)
  if (!restored) return
  useStone.setState({ panes: restored.panes, activePane: restored.activePane })
  // Loaded the way switching tabs loads a note, with its panels.
  useStone.getState().focusTab(restored.activePane, restored.panes[restored.activePane].active)
}

let saving = false

/** Save the layout whenever the tabs or splits change, from now on. */
export function keepWorkspaceSaved(): void {
  if (saving) return
  saving = true
  useStone.subscribe((state, before) => {
    if (!state.vaultPath || (state.panes === before.panes && state.activePane === before.activePane)) return
    // The layout is a convenience; failing to save it is not worth an error.
    void window.stone.layout.set(layoutToSave(state.panes, state.activePane)).catch(() => undefined)
  })
}
