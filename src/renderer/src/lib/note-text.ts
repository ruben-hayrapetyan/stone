import { countWords } from '@shared/word-count'
import { headingsOf, type Heading } from './quick-query'

/** What can be read from the whole of a note's text, by name. */
export interface Readings {
  words: number
  headings: Heading[]
}

export type Reading = keyof Readings

const readers: { [R in Reading]: (text: string) => Readings[R] } = { words: countWords, headings: headingsOf }

export const read = <R extends Reading>(reading: R, text: string): Readings[R] => readers[reading](text)
