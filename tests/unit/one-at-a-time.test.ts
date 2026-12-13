/**
 * Changes to one file run one at a time, each starting once the one before has finished (PROGRESS.md decision 469).
 * A file changed by reading it, changing the copy and writing it back lost a change made in between, and two writes
 * through one temporary file failed when the first had already moved it into place.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { oneAtATime } from '../../src/shared/one-at-a-time'

const later = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

describe('oneAtATime', () => {
  it('starts each task once the one before it has finished, though the first takes longest', async () => {
    const inTurn = oneAtATime()
    const seen: string[] = []
    const task = (name: string, ms: number) => async (): Promise<string> => {
      seen.push(`start ${name}`)
      await later(ms)
      seen.push(`end ${name}`)
      return name
    }
    const results = await Promise.all([inTurn(task('a', 20)), inTurn(task('b', 0)), inTurn(task('c', 5))])
    expect(results).toEqual(['a', 'b', 'c'])
    expect(seen).toEqual(['start a', 'end a', 'start b', 'end b', 'start c', 'end c'])
  })

  it('gives a failed task its own error and still runs the next', async () => {
    const inTurn = oneAtATime()
    const failed = inTurn(async () => {
      throw new Error('could not write')
    })
    const next = inTurn(async () => 'written')
    await expect(failed).rejects.toThrow('could not write')
    await expect(next).resolves.toBe('written')
  })

  it('keeps separate turns for separate runners', async () => {
    const first = oneAtATime()
    const second = oneAtATime()
    const seen: string[] = []
    const slow = first(async () => {
      await later(20)
      seen.push('slow')
    })
    await second(async () => {
      seen.push('quick')
    })
    await slow
    expect(seen).toEqual(['quick', 'slow'])
  })
})

describe('oneAtATime, for any tasks and delays', () => {
  it('finishes them in the order they were given, never two at once', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.tuple(fc.nat(3), fc.boolean()), { maxLength: 8 }), async (tasks) => {
        const inTurn = oneAtATime()
        let running = 0
        let most = 0
        const finished: number[] = []
        const runs = tasks.map(([ms, fails], index) =>
          inTurn(async () => {
            running++
            most = Math.max(most, running)
            await later(ms)
            running--
            finished.push(index)
            if (fails) throw new Error(String(index))
            return index
          }).catch(() => -1)
        )
        const results = await Promise.all(runs)
        expect(finished).toEqual(tasks.map((_, index) => index))
        expect(results).toEqual(tasks.map(([, fails], index) => (fails ? -1 : index)))
        expect(most).toBeLessThanOrEqual(1)
      }),
      { numRuns: 40 }
    )
  })
})
