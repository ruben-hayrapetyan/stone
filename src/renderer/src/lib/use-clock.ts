import { useSyncExternalStore } from 'react'
import { currentTick, onEveryTick } from './page-clock'
import { today } from './dates'

/**
 * Also read when the window comes to the front: a window in the background has its timers slowed to one a minute,
 * and after the computer has slept the timer fires only as long after waking as it had left to run.
 */
function subscribe(listener: () => void): () => void {
  const stop = onEveryTick(listener)
  window.addEventListener('focus', listener)
  return () => {
    stop()
    window.removeEventListener('focus', listener)
  }
}

/** The time to ten seconds, drawn again every ten seconds. */
export function useNow(): number {
  return useSyncExternalStore(subscribe, currentTick)
}

/** Today's date, drawn again when the day changes. */
export function useToday(): string {
  return useSyncExternalStore(subscribe, today)
}
