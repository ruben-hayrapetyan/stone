import { read, type Reading, type Readings } from './note-text'

/** A note's text, what is to be read from it, and the number its answer comes back under. */
export interface TextAsked {
  id: number
  reading: Reading
  text: string
}

export interface TextAnswer {
  id: number
  found: Readings[Reading]
}

// What is read from the whole of a note while it is typed in is read here: in 60,000 lines its words took 100 ms and
// its headings 50, and either held up the next key (decision 656).
self.onmessage = ({ data }: MessageEvent<TextAsked>) => {
  const answer: TextAnswer = { id: data.id, found: read(data.reading, data.text) }
  self.postMessage(answer)
}
