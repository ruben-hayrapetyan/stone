/**
 * Which notes have changed since a window last read the vault, so after a save it reads that one note and not 5,000
 * (decision 659). A mark is the version a window was given with its last read.
 */
export class ChangeLog {
  private version = 0
  /** When everything was read afresh, as a vault opened is: a mark from before it reads everything. */
  private wholeFrom = 0
  private readonly changedAt = new Map<string, number>()

  noteChanged(relPath: string): void {
    // Set again at the end, so the paths come out in the order they last changed.
    this.changedAt.delete(relPath)
    this.changedAt.set(relPath, ++this.version)
  }

  everythingChanged(): void {
    this.changedAt.clear()
    this.wholeFrom = ++this.version
  }

  /** The notes changed after a mark, and the mark to give next time; no paths when everything is to be read. */
  since(mark: number | null): { version: number; paths: string[] | null } {
    if (mark === null || mark < this.wholeFrom) return { version: this.version, paths: null }
    const paths = [...this.changedAt].filter(([, at]) => at > mark).map(([relPath]) => relPath)
    return { version: this.version, paths }
  }
}
