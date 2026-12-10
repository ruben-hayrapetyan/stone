import { lineDiff, type LineChunk } from '@shared/line-changes'
import DiffWorker from './git-diff.worker?worker&inline'
import type { DiffAnswer, DiffAsked } from './git-diff.worker'

/**
 * One worker diffs for every editor's Git gutter (PROGRESS.md decision 138).
 * It is inlined as a `blob:` worker, as PDF.js's is, since a packaged Stone
 * runs from `file://`, where Chromium starts no module worker. Should it fail,
 * the diffs run in the page: slower, but the marks stay right.
 */

let worker: Worker | null = null
let failed = false
let nextId = 1
const waiting = new Map<number, { asked: DiffAsked; answer: (chunks: LineChunk[]) => void }>()

export function diffOffThePage(head: string, text: string): Promise<LineChunk[]> {
  if (failed) return Promise.resolve(lineDiff(head, text))
  const asked: DiffAsked = { id: nextId++, head, text }
  return new Promise((answer) => {
    waiting.set(asked.id, { asked, answer })
    started().postMessage(asked)
  })
}

function started(): Worker {
  if (worker) return worker
  worker = new DiffWorker()
  worker.onmessage = ({ data }: MessageEvent<DiffAnswer>) => {
    waiting.get(data.id)?.answer(data.chunks)
    waiting.delete(data.id)
  }
  worker.onerror = () => {
    failed = true
    for (const { asked, answer } of waiting.values()) answer(lineDiff(asked.head, asked.text))
    waiting.clear()
  }
  return worker
}
