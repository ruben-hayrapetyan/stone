/**
 * Writes held back while changes come quickly, the latest of each file. A canvas writes a change 600 ms after the
 * last one, so a drag does not write on every frame, and leaving the canvas sooner threw the waiting write away
 * (decision 452). What is held is written at once when flushed, and a read can wait for that.
 */
export class PendingWrites<T> {
  private readonly held = new Map<string, { data: T; timer: ReturnType<typeof setTimeout> }>()
  // The last write of each file still on its way; the next waits for it, so a slow one cannot land over a newer one.
  private readonly going = new Map<string, Promise<void>>()

  constructor(
    private readonly write: (relPath: string, data: T) => Promise<unknown>,
    private readonly failed: (error: Error) => void,
    private readonly delayMs: number
  ) {}

  /** Holds `data` for the file in place of what was held, to be written once the delay passes with no newer change. */
  hold(relPath: string, data: T): void {
    const earlier = this.held.get(relPath)
    if (earlier) clearTimeout(earlier.timer)
    this.held.set(relPath, { data, timer: setTimeout(() => this.send(relPath), this.delayMs) })
  }

  /** Whether the file has a write held or on its way, which a read of it would not yet show (decision 453). */
  busy(relPath: string): boolean {
    return this.held.has(relPath) || this.going.has(relPath)
  }

  /** Writes everything held now, and resolves once every write, these and those already on their way, has landed. */
  async flush(): Promise<void> {
    for (const relPath of [...this.held.keys()]) this.send(relPath)
    await Promise.all([...this.going.values()])
  }

  private send(relPath: string): void {
    const entry = this.held.get(relPath)!
    clearTimeout(entry.timer)
    this.held.delete(relPath)
    const before = this.going.get(relPath) ?? Promise.resolve()
    const landed: Promise<void> = before
      .then(() => this.write(relPath, entry.data))
      .then(
        () => undefined,
        (error: Error) => this.failed(error)
      )
      .finally(() => {
        if (this.going.get(relPath) === landed) this.going.delete(relPath)
      })
    this.going.set(relPath, landed)
  }
}
