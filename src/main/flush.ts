/**
 * Asking windows to write what is still waiting in their autosave timers, and
 * waiting until they have. Needed before quitting, and before a window's vault
 * changes, when a late save would land in the new vault.
 */

export interface FlushTarget {
  id: number
  send(): void
}

export interface FlushChannel {
  /** Listen for a window saying it has flushed; returns a function that stops listening. */
  onFlushed(listener: (senderId: number) => void): () => void
}

/** Resolve once every window has flushed, or at the time limit, so a hung window can't block anything. */
export function flushWindows(
  targets: FlushTarget[],
  channel: FlushChannel,
  timeoutMs: number,
  setTimer: (run: () => void, ms: number) => unknown = setTimeout
): Promise<'flushed' | 'timed out'> {
  if (targets.length === 0) return Promise.resolve('flushed')
  return new Promise((resolve) => {
    const waiting = new Set(targets.map((target) => target.id))
    const stop = channel.onFlushed((senderId) => {
      waiting.delete(senderId)
      if (waiting.size === 0) finish('flushed')
    })
    function finish(outcome: 'flushed' | 'timed out'): void {
      stop()
      resolve(outcome)
    }
    setTimer(() => finish('timed out'), timeoutMs)
    for (const target of targets) target.send()
  })
}
