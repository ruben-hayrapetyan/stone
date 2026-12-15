import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fewAtATime } from '../../src/shared/few-at-a-time'

const later = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe('working through a list a few at a time (decision 661)', () => {
  it('gives the answers in the order of the list, however the work finishes', async () => {
    const answers = await fewAtATime([30, 1, 20, 5], 3, async (ms) => {
      await later(ms)
      return ms * 2
    })
    expect(answers).toEqual([60, 2, 40, 10])
  })

  it('has no more than so many under way at once', async () => {
    let underWay = 0
    let most = 0
    await fewAtATime(Array.from({ length: 12 }, (_, i) => i), 4, async () => {
      most = Math.max(most, ++underWay)
      await later(2)
      underWay--
    })
    expect(most).toBe(4)
  })

  it('gives nothing for an empty list', async () => {
    expect(await fewAtATime([], 4, async () => 1)).toEqual([])
  })

  it('fails as the first work to fail does', async () => {
    const working = fewAtATime([1, 2, 3], 2, async (n) => {
      if (n === 2) throw new Error('two')
      return n
    })
    await expect(working).rejects.toThrow('two')
  })
})

describe('working through a list a few at a time, for any list', () => {
  it('gives what working through it one at a time gives', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.nat(3)), fc.integer({ min: 1, max: 5 }), async (delays, atOnce) => {
        const answers = await fewAtATime(delays, atOnce, async (ms, i) => {
          await later(ms)
          return `${i}:${ms}`
        })
        expect(answers).toEqual(delays.map((ms, i) => `${i}:${ms}`))
      }),
      { numRuns: 40 }
    )
  })
})
