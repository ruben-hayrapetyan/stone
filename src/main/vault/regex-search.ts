/**
 * A regular expression searched for across the vault's notes. It runs in a worker thread (`search-worker.ts`), so
 * that a pattern that takes too long can be stopped without stopping Stone (decision 480).
 */
import { withLf } from '@shared/line-endings'
import { lineMatches } from '@shared/search-lines'
import type { SearchMatch } from '@shared/types'
import { countMatches } from './replace'

export interface RegexJob {
  source: string
  flags: string
  limit: number
  notes: { relPath: string; path: string }[]
}

export interface RegexFound {
  relPath: string
  count: number
  shown: SearchMatch[]
}

/** The notes that match, each with its matching lines and its count; `starting` is told as each note is begun. */
export async function runRegexJob(
  job: RegexJob,
  read: (path: string) => Promise<string>,
  starting: () => void
): Promise<RegexFound[]> {
  const matcher = new RegExp(job.source, job.flags)
  const every = new RegExp(job.source, `${job.flags}g`)
  const found: RegexFound[] = []
  for (const note of job.notes) {
    if (found.length >= job.limit) break
    starting()
    let raw: string
    try {
      raw = withLf(await read(note.path))
    } catch {
      continue
    }
    const count = countMatches(raw, every)
    if (count > 0) found.push({ relPath: note.relPath, count, shown: lineMatches(raw, matcher) })
  }
  return found
}
