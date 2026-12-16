/**
 * The time to ten seconds, for pages that say how long ago something was or which day it is (decision 693). Such a
 * page worked its times out when the vault changed and at no other time, so a window left open for days said
 * "1 min ago" for an hour and kept yesterday's "Today" past midnight. Ten seconds keeps "2 min ago" from showing a
 * minute late, as a clock read once a minute would.
 */

const TICK = 10_000

const listeners = new Set<() => void>()
let timer: ReturnType<typeof setTimeout> | null = null

/** The start of the current ten seconds: every read within them gives the same value, as React asks of a store. */
export function currentTick(): number {
  return Math.floor(Date.now() / TICK) * TICK
}

function nextTick(): void {
  timer = setTimeout(() => {
    for (const listener of listeners) listener()
    nextTick()
  }, currentTick() + TICK - Date.now())
}

/** Calls `listener` every ten seconds until the returned function is called. One timer serves all. */
export function onEveryTick(listener: () => void): () => void {
  listeners.add(listener)
  if (timer === null) nextTick()
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0 || timer === null) return
    clearTimeout(timer)
    timer = null
  }
}
