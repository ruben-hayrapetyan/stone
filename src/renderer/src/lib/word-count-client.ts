import { useEffect, useRef, useState } from 'react'
import { countWords } from '@shared/word-count'
import WordsWorker from './word-count.worker?worker&inline'
import type { WordsAnswer, WordsAsked } from './word-count.worker'

/**
 * The status bar's word count, made in a worker once typing pauses (decision 656), as the Git gutter's diffs are
 * (decision 138): counting a 60,000-line note took 100 ms, at every key. Should the worker fail, the page counts.
 */

/** How long typing pauses before the words are counted again. */
const TYPING_PAUSE_MS = 250

let worker: Worker | null = null
let failed = false
let nextId = 1
const waiting = new Map<number, { text: string; answer: (words: number) => void }>()

function wordsOffThePage(text: string): Promise<number> {
  if (failed) return Promise.resolve(countWords(text))
  const asked: WordsAsked = { id: nextId++, text }
  return new Promise((answer) => {
    waiting.set(asked.id, { text, answer })
    started().postMessage(asked)
  })
}

function started(): Worker {
  if (worker) return worker
  worker = new WordsWorker()
  worker.onmessage = ({ data }: MessageEvent<WordsAnswer>) => {
    waiting.get(data.id)?.answer(data.words)
    waiting.delete(data.id)
  }
  worker.onerror = () => {
    failed = true
    for (const { text, answer } of waiting.values()) answer(countWords(text))
    waiting.clear()
  }
  return worker
}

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
      void wordsOffThePage(content).then((words) => {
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
