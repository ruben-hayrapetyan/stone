/**
 * Run all in a notebook of two languages runs its blocks top to bottom and stops at a failure (third audit,
 * files-search 7; decision 153). Every block was started at once, so each language's session ran its own blocks in
 * order while the two sessions raced, and a block below a failure in the other language ran anyway.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { runBatches, stopsRunAll } from '../../src/renderer/src/editor/run-order'
import type { CodeRunResult } from '../../src/shared/types'

const block = (session: string | null, name: string) => ({ session, name })
const names = (batches: { name: string }[][]): string[][] => batches.map((batch) => batch.map((b) => b.name))
const ended = (result: Partial<CodeRunResult> | null, error: string | null = null) => ({
  error,
  result: result && ({ code: 0, signal: null, timedOut: false, cancelled: false, ...result } as CodeRunResult)
})

describe('the runs Run all makes of a note’s blocks', () => {
  it('starts the blocks of one session together, as its session runs them in order and stops at a failure', () => {
    const blocks = [block('python', 'a'), block('python', 'b'), block('python', 'c')]
    expect(names(runBatches(blocks, (b) => b.session))).toEqual([['a', 'b', 'c']])
  })

  it('waits for a run of one language before the next, top to bottom', () => {
    const blocks = [block('python', 'a'), block('bash', 'b'), block('python', 'c'), block('bash', 'd')]
    expect(names(runBatches(blocks, (b) => b.session))).toEqual([['a'], ['b'], ['c'], ['d']])
  })

  it('keeps blocks that run on their own together, as before', () => {
    const blocks = [block(null, 'a'), block(null, 'b'), block('python', 'c')]
    expect(names(runBatches(blocks, (b) => b.session))).toEqual([['a', 'b'], ['c']])
  })

  it('makes no runs of no blocks', () => {
    expect(runBatches([], () => null)).toEqual([])
  })
})

describe('whether a block’s end stops Run all after it', () => {
  it('does not for a block that ran to its end', () => {
    expect(stopsRunAll(ended({ code: 0 }))).toBe(false)
  })

  it('does for a block that failed, was stopped, ran out of time, or never ran', () => {
    expect(stopsRunAll(ended({ code: 1 }))).toBe(true)
    expect(stopsRunAll(ended({ code: null, signal: 'SIGTERM' }))).toBe(true)
    expect(stopsRunAll(ended({ cancelled: true }))).toBe(true)
    expect(stopsRunAll(ended({ timedOut: true }))).toBe(true)
    expect(stopsRunAll(ended(null, 'No runner for brainfuck.'))).toBe(true)
    expect(stopsRunAll(ended(null))).toBe(true)
  })
})

describe('the runs Run all makes, for any blocks', () => {
  it('keeps every block once, in the note’s order, each run of one session only', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('python', 'bash', null)), (sessions) => {
        const blocks = sessions.map((session, i) => block(session, String(i)))
        const batches = runBatches(blocks, (b) => b.session)
        expect(batches.flat()).toEqual(blocks)
        for (const batch of batches) expect(new Set(batch.map((b) => b.session)).size).toBe(1)
        batches.slice(1).forEach((batch, i) => expect(batch[0].session).not.toBe(batches[i].at(-1)!.session))
      })
    )
  })
})
