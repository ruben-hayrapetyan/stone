/**
 * What to do when a window's page dies.
 *
 * A dead page used to be logged and left: the window stayed open and blank,
 * and nothing told the user. Now the page is reloaded and says why, unless it
 * keeps dying, when reloading again would only loop, so the user is asked.
 */

export const CRASH_WINDOW_MS = 60_000
export const CRASH_LIMIT = 3

export interface CrashResponse {
  action: 'ignore' | 'reload' | 'ask'
  /** When the page died within the last minute, this crash included. */
  recent: number[]
}

/** `reason` is Electron's render-process-gone reason; `recent` the times of earlier crashes. */
export function respondToCrash(reason: string, recent: number[], now: number): CrashResponse {
  const lastMinute = recent.filter((time) => now - time <= CRASH_WINDOW_MS)
  if (reason === 'clean-exit') return { action: 'ignore', recent: lastMinute }
  const within = [...lastMinute, now]
  return { action: within.length >= CRASH_LIMIT ? 'ask' : 'reload', recent: within }
}

const WHAT_HAPPENED: Record<string, string> = {
  oom: 'ran out of memory',
  killed: 'was stopped by the system'
}

/** What the reloaded page tells the user. */
export function crashNotice(reason: string): string {
  return `The window ${WHAT_HAPPENED[reason] ?? 'crashed'} and was reloaded. Edits made in the second before may be lost.`
}
