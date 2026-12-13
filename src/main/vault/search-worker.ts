/** The worker thread a regex search of the vault runs in; `RegexSearches` starts and stops it (decision 480). */
import { parentPort, workerData } from 'node:worker_threads'
import { readNote } from './fs'
import { runRegexJob, type RegexJob } from './regex-search'

const port = parentPort!
runRegexJob(workerData as RegexJob, readNote, () => port.postMessage({ starting: true })).then(
  (found) => port.postMessage({ found }),
  (error: Error) => port.postMessage({ failed: error.message })
)
