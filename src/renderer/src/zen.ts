import { create } from 'zustand'
import { composing } from './lib/composing'

/**
 * Zen mode, as VS Code's: only the text, full screen. Escape pressed twice
 * leaves it, as there; once is still Escape for whatever has the focus.
 */
export const useZen = create<{ on: boolean }>(() => ({ on: false }))

/** Two presses this close together count as a double Escape. */
const DOUBLE_PRESS_MS = 600
let lastEscape = 0

function onKey(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || composing(event)) return
  const now = event.timeStamp
  if (now - lastEscape < DOUBLE_PRESS_MS) setZen(false)
  lastEscape = now
}

export function setZen(on: boolean): void {
  if (useZen.getState().on === on) return
  useZen.setState({ on })
  void window.stone.window.setFullScreen(on)
  if (on) window.addEventListener('keydown', onKey, true)
  else window.removeEventListener('keydown', onKey, true)
  lastEscape = 0
}

export function toggleZen(): void {
  setZen(!useZen.getState().on)
}
