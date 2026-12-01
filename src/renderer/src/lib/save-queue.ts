/**
 * When each open note is written: a while after the last edit, at once when
 * asked, and all together before anything moves files or the app stops.
 *
 * A flush used to wait only for saves still on a timer. A save whose timer had
 * just fired was already on its way, unawaited, so a folder rename could run
 * first and the save then re-created the old folder. Two saves of one note
 * could also overlap and land out of order. Saves of one note now run one
 * after another, and a flush waits for those already running too.
 */

export interface SaveQueue {
  /** Save after the delay, restarting it if an edit is already waiting. */
  schedule(key: string): void
  /** Save now, after any save of the same note that is still running. */
  saveNow(key: string): Promise<void>
  /** Save everything waiting, and resolve once no save is running. Never rejects. */
  flush(): Promise<void>
  /** Notes whose edits are waiting on a timer. */
  pending(): string[]
}

export function createSaveQueue(save: (key: string) => Promise<void>, delayMs: number): SaveQueue {
  const timers = new Map<string, ReturnType<typeof setTimeout>>()
  const running = new Map<string, Promise<void>>()

  function saveNow(key: string): Promise<void> {
    clearTimeout(timers.get(key))
    timers.delete(key)
    // With nothing ahead it starts at once, which a flush during unload depends on.
    // A previous save's failure was reported to its own caller; this one runs regardless.
    const previous = running.get(key)
    const started = previous
      ? previous.catch(() => undefined).then(() => save(key))
      : new Promise<void>((resolve) => resolve(save(key)))
    const current: Promise<void> = started.finally(() => {
      if (running.get(key) === current) running.delete(key)
    })
    running.set(key, current)
    return current
  }

  return {
    schedule(key) {
      clearTimeout(timers.get(key))
      timers.set(key, setTimeout(() => void saveNow(key).catch(() => undefined), delayMs))
    },
    saveNow,
    async flush() {
      for (const key of [...timers.keys()]) void saveNow(key).catch(() => undefined)
      await Promise.allSettled([...running.values()])
    },
    pending: () => [...timers.keys()]
  }
}
