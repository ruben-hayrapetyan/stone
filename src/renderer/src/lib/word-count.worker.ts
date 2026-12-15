import { countWords } from '@shared/word-count'

/** A note's text, with the number its count comes back under. */
export interface WordsAsked {
  id: number
  text: string
}

export interface WordsAnswer {
  id: number
  words: number
}

// The status bar's count is made here: 100 ms for a 60,000-line note, which held up every key (decision 656).
self.onmessage = ({ data }: MessageEvent<WordsAsked>) => {
  const answer: WordsAnswer = { id: data.id, words: countWords(data.text) }
  self.postMessage(answer)
}
