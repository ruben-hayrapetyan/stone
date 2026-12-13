/**
 * The regex search's worker, run in the test's own thread: Vitest cannot start a worker from TypeScript source, and
 * electron-vite builds the real one (`src/main/vault/search-worker.ts`), which the scenarios in tests/ui run.
 */
import { EventEmitter } from 'node:events'
import { readNote } from '../../src/main/vault/fs'
import { runRegexJob, type RegexJob } from '../../src/main/vault/regex-search'

export default function createSearchWorker(options: { workerData: RegexJob }): EventEmitter & {
  terminate: () => Promise<number>
} {
  const worker = Object.assign(new EventEmitter(), { terminate: async () => 0 })
  const tell = (message: unknown): boolean => worker.emit('message', message)
  void Promise.resolve()
    .then(() => runRegexJob(options.workerData, readNote, () => tell({ starting: true })))
    .then(
      (found) => tell({ found }),
      (error: Error) => tell({ failed: error.message })
    )
  return worker
}
