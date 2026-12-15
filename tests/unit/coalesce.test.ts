/**
 * Reading the vault into the window one read at a time (PROGRESS.md decision 616, the fourth audit's long-sessions 1).
 * Every note changed outside Stone read the whole vault into the window again, so 500 changed at once read it 500
 * times, gigabytes, and crashed the window. A read asked for while one is under way waits for one more, started after
 * it, which every request made meanwhile shares.
 */
import { describe, expect, it } from 'vitest'
import { coalesce } from '../../src/renderer/src/lib/coalesce'

function gatedRuns() {
  const started: (() => void)[] = []
  const run = (): Promise<void> => new Promise((done) => started.push(done))
  return { run, started, finish: (n: number) => started[n]() }
}

const settle = (): Promise<void> => new Promise((done) => setTimeout(done, 0))

describe('a run asked for one at a time (decision 616)', () => {
  it('starts at once when none is under way', async () => {
    const { run, started, finish } = gatedRuns()
    const request = coalesce(run)
    const done = request()
    expect(started).toHaveLength(1)
    finish(0)
    await expect(done).resolves.toBeUndefined()
  })

  it('runs once more after the one under way, however many ask meanwhile, and answers them all then', async () => {
    const { run, started, finish } = gatedRuns()
    const request = coalesce(run)
    void request()
    const answered: number[] = []
    const asked = [1, 2, 3].map((n) => request().then(() => answered.push(n)))
    expect(started).toHaveLength(1)
    finish(0)
    await settle()
    expect([started.length, answered]).toEqual([2, []])
    finish(1)
    await Promise.all(asked)
    expect([started.length, answered]).toEqual([2, [1, 2, 3]])
  })

  it('starts afresh once the last has ended', async () => {
    const { run, started, finish } = gatedRuns()
    const request = coalesce(run)
    const first = request()
    finish(0)
    await first
    void request()
    expect(started).toHaveLength(2)
  })

  it('runs the next even when the one under way failed, and gives each its own answer', async () => {
    let calls = 0
    let failFirst!: (error: Error) => void
    const request = coalesce(() => {
      calls++
      return calls === 1 ? new Promise<void>((_, no) => (failFirst = no)) : Promise.resolve()
    })
    const first = request()
    const second = request()
    failFirst(new Error('The vault is gone.'))
    await expect(first).rejects.toThrow('The vault is gone.')
    await expect(second).resolves.toBeUndefined()
    expect(calls).toBe(2)
  })
})
