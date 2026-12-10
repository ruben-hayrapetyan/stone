/** A note as it stood, and its last commit, for the worker to diff. */
export interface DiffJob<Doc> {
  head: string
  doc: Doc
}

/**
 * The Git gutter's diffs run in a worker (PROGRESS.md decision 138), one at a
 * time, since a long note can take the worker half a second. A diff asked for
 * while another runs waits its turn, and only the newest waits: the note has
 * moved on from any older one. An answer is used only while the note and its
 * last commit are still the ones it was asked for. Versions of the note are
 * compared by identity, which suits the editor's immutable texts.
 */
export class DiffTurns<Doc> {
  private running: DiffJob<Doc> | null = null
  private waiting: DiffJob<Doc> | null = null

  /** The job to send to the worker now, or null when it waits its turn or is already running. */
  ask(job: DiffJob<Doc>): DiffJob<Doc> | null {
    if (this.running === null) {
      this.running = job
      return job
    }
    this.waiting = same(job, this.running) ? null : job
    return null
  }

  /**
   * The worker has answered the running job. Whether its answer fits the note
   * as it stands, and the next job to send: the waiting one, unless the note
   * has changed since, in which case typing will ask for a newer one.
   */
  answered(head: string | null, doc: Doc): { fits: boolean; next: DiffJob<Doc> | null } {
    const now = head === null ? null : { head, doc }
    const fits = this.running !== null && now !== null && same(this.running, now)
    this.running = this.waiting !== null && now !== null && same(this.waiting, now) ? this.waiting : null
    this.waiting = null
    return { fits, next: this.running }
  }
}

function same<Doc>(a: DiffJob<Doc>, b: DiffJob<Doc>): boolean {
  return a.head === b.head && a.doc === b.doc
}
