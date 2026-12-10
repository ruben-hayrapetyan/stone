import { lineDiff, type LineChunk } from '@shared/line-changes'

/** A note's last commit and its text now, with the number its answer comes back under. */
export interface DiffAsked {
  id: number
  head: string
  text: string
}

export interface DiffAnswer {
  id: number
  chunks: LineChunk[]
}

// The Git gutter's diff runs here, so the half second a long note can take does not hold up the page (decision 138).
self.onmessage = ({ data }: MessageEvent<DiffAsked>) => {
  const answer: DiffAnswer = { id: data.id, chunks: lineDiff(data.head, data.text) }
  self.postMessage(answer)
}
