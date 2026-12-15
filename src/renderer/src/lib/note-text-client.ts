import { useEffect, useRef, useState } from 'react'
import NoteTextWorker from './note-text.worker?worker&inline'
import type { TextAnswer, TextAsked } from './note-text.worker'
import { read, type Reading, type Readings } from './note-text'
import type { Heading } from './quick-query'

/**
 * The status bar's word count and the overview ruler's headings, read in a worker once typing pauses (decisions 656
 * and 657), as the Git gutter's diffs are (decision 138): in a 60,000-line note counting took 100 ms and finding the
 * headings 50, at every pause. Should the worker fail, the page reads them.
 */

/** How long typing pauses before the words are counted again. */
const TYPING_PAUSE_MS = 250

let worker: Worker | null = null
let failed = false
let nextId = 1
const waiting = new Map<number, { reading: Reading; text: string; answer: (found: Readings[Reading]) => void }>()

function offThePage<R extends Reading>(reading: R, text: string): Promise<Readings[R]> {
  if (failed) return Promise.resolve(read(reading, text))
  const asked: TextAsked = { id: nextId++, reading, text }
  return new Promise((answer) => {
    // The worker answers each number with what was asked under it.
    waiting.set(asked.id, { reading, text, answer: (found) => answer(found as Readings[R]) })
    started().postMessage(asked)
  })
}

function started(): Worker {
  if (worker) return worker
  worker = new NoteTextWorker()
  worker.onmessage = ({ data }: MessageEvent<TextAnswer>) => {
    waiting.get(data.id)?.answer(data.found)
    waiting.delete(data.id)
  }
  worker.onerror = () => {
    failed = true
    for (const { reading, text, answer } of waiting.values()) answer(read(reading, text))
    waiting.clear()
  }
  return worker
}

/** A note's headings, found off the page. */
export const headingsOffThePage = (text: string): Promise<Heading[]> => offThePage('headings', text)

/**
 * The words in a note's text: counted at once for a note just shown, then again each time typing pauses. Null until
 * the note's first count comes back, and for no note.
 */
export function useWordCount(relPath: string | null, content: string | null): number | null {
  const [counted, setCounted] = useState<{ relPath: string; words: number } | null>(null)
  // Which note the last count asked was for, so a note just shown is counted without waiting.
  const asked = useRef<string | null>(null)
  useEffect(() => {
    if (relPath === null || content === null) return
    let current = true
    const pause = asked.current === relPath ? TYPING_PAUSE_MS : 0
    asked.current = relPath
    const timer = setTimeout(() => {
      void offThePage('words', content).then((words) => {
        if (current) setCounted({ relPath, words })
      })
    }, pause)
    return () => {
      current = false
      clearTimeout(timer)
    }
  }, [relPath, content])
  return content !== null && counted !== null && counted.relPath === relPath ? counted.words : null
}
