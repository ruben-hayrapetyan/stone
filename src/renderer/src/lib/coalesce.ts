/**
 * A run asked for again and again, as the vault's read into the window is by every note changed outside Stone, made
 * one at a time. A request while one is under way waits for one more run, started after it, so it sees what changed
 * before it asked; every request made meanwhile shares that run. 500 notes changed at once read the whole vault 500
 * times, gigabytes, and crashed the window (decision 616).
 */
export function coalesce(run: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | null = null
  let next: Promise<void> | null = null

  const start = (): Promise<void> => {
    const current = run().finally(() => {
      if (running === current) running = null
    })
    running = current
    return current
  }

  return () => {
    if (!running) return start()
    next ??= running
      .catch(() => undefined)
      .then(() => {
        next = null
        return start()
      })
    return next
  }
}
