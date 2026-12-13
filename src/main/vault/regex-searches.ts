import createSearchWorker from './search-worker?nodeWorker'
import type { RegexFound, RegexJob } from './regex-search'

/** How long one note may take: a pattern that runs away does so on one note, while a large vault takes many. */
const NOTE_BUDGET_MS = 3000

const STOPPED =
  `The search was stopped: this pattern took over ${NOTE_BUDGET_MS / 1000} seconds on one note. A repeat inside a ` +
  'repeat, such as (a+)+, can take time that doubles with each letter it meets.'

type Message = { starting: true } | { found: RegexFound[] } | { failed: string }

/**
 * A vault's regex searches, each in a worker thread. The search ran a typed pattern on Stone's main process, and one
 * such as `(a+)+b` over a long run of a's held it until it ended, so Stone answered nothing (decision 480). A newer
 * search ends the one before it, whose answer is no longer wanted: that one resolves to null.
 */
export class RegexSearches {
  private endRunning: (() => void) | null = null

  run(job: RegexJob): Promise<RegexFound[] | null> {
    this.endRunning?.()
    return new Promise((resolve, reject) => {
      const worker = createSearchWorker({ workerData: job })
      let timer: ReturnType<typeof setTimeout> | undefined
      const end = (): void => {
        clearTimeout(timer)
        void worker.terminate()
        if (this.endRunning === superseded) this.endRunning = null
      }
      const settle = (found: RegexFound[] | null): void => {
        end()
        resolve(found)
      }
      const fail = (error: Error): void => {
        end()
        reject(error)
      }
      const superseded = (): void => settle(null)
      const startBudget = (): void => {
        clearTimeout(timer)
        timer = setTimeout(() => fail(new Error(STOPPED)), NOTE_BUDGET_MS)
      }
      this.endRunning = superseded
      startBudget()
      worker.on('message', (message: Message) => {
        if ('starting' in message) startBudget()
        else if ('found' in message) settle(message.found)
        else fail(new Error(message.failed))
      })
      worker.on('error', fail)
    })
  }
}
