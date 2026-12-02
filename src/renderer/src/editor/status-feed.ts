import type { EditorState } from '@codemirror/state'

/**
 * The cursor of the editor last used, for the status bar. It changes on every
 * keystroke, which is too often for the store: every component reading the
 * store would be asked to render again.
 */
export interface CursorSnapshot {
  relPath: string
  state: EditorState
}

let current: CursorSnapshot | null = null
const listeners = new Set<() => void>()

export function publishCursor(relPath: string, state: EditorState): void {
  current = { relPath, state }
  for (const listener of listeners) listener()
}

export function cursorSnapshot(): CursorSnapshot | null {
  return current
}

export function subscribeCursor(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
