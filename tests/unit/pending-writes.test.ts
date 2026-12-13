/**
 * Writes held back while changes come quickly, the latest of each file (PROGRESS.md decision 452). A canvas writes a
 * change 600 ms after the last one, so a drag does not write on every frame, and leaving the canvas sooner threw the
 * waiting write away. What is held is now written at once when asked, and a read can wait for it.
 */
import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PendingWrites } from '../../src/renderer/src/lib/pending-writes'

let written: Array<[string, number]>
let failures: string[]

beforeEach(() => {
  vi.useFakeTimers()
  written = []
  failures = []
})

afterEach(() => {
  vi.useRealTimers()
})

/** Writes that land at once, kept in the order they landed. */
const landing = (): PendingWrites<number> =>
  new PendingWrites<number>(
    async (relPath, data) => void written.push([relPath, data]),
    (error) => void failures.push(error.message),
    600
  )

describe('writes held back while changes come quickly (decision 452)', () => {
  it('writes a file’s latest data once the delay passes with no newer change', async () => {
    const writes = landing()
    writes.hold('Board.canvas', 1)
    await vi.advanceTimersByTimeAsync(400)
    writes.hold('Board.canvas', 2)
    await vi.advanceTimersByTimeAsync(400)
    expect(written).toEqual([])
    await vi.advanceTimersByTimeAsync(200)
    expect(written).toEqual([['Board.canvas', 2]])
  })

  it('writes each file its own latest', async () => {
    const writes = landing()
    writes.hold('One.canvas', 1)
    writes.hold('Two.canvas', 2)
    writes.hold('One.canvas', 3)
    await vi.advanceTimersByTimeAsync(600)
    expect(written).toEqual([
      ['Two.canvas', 2],
      ['One.canvas', 3]
    ])
  })

  it('writes what is held at once when flushed, and not again when the delay would have passed', async () => {
    const writes = landing()
    writes.hold('Board.canvas', 1)
    await writes.flush()
    expect(written).toEqual([['Board.canvas', 1]])
    await vi.advanceTimersByTimeAsync(600)
    expect(written).toEqual([['Board.canvas', 1]])
  })

  it('resolves a flush with nothing held at once', async () => {
    await landing().flush()
    expect(written).toEqual([])
  })

  it('waits, when flushed, for writes on their way, and writes one file’s in the order they were held', async () => {
    const finish: Array<() => void> = []
    const writes = new PendingWrites<number>(
      (relPath, data) =>
        new Promise<void>((resolve) => {
          written.push([relPath, data])
          finish.push(resolve)
        }),
      () => {},
      600
    )
    writes.hold('Board.canvas', 1)
    await vi.advanceTimersByTimeAsync(600)
    writes.hold('Board.canvas', 2)
    let flushed = false
    const flushing = writes.flush().then(() => (flushed = true))
    await vi.advanceTimersByTimeAsync(0)
    // The second waits for the first to land, so a slow first cannot land over it.
    expect(written).toEqual([['Board.canvas', 1]])
    finish[0]()
    await vi.advanceTimersByTimeAsync(0)
    expect(written).toEqual([
      ['Board.canvas', 1],
      ['Board.canvas', 2]
    ])
    expect(flushed).toBe(false)
    finish[1]()
    await flushing
    expect(flushed).toBe(true)
  })

  it('reports a write that fails, and still writes what comes after', async () => {
    let fail = true
    const writes = new PendingWrites<number>(
      async (relPath, data) => {
        if (fail) throw new Error('The disk is full.')
        written.push([relPath, data])
      },
      (error) => void failures.push(error.message),
      600
    )
    writes.hold('Board.canvas', 1)
    await writes.flush()
    expect(failures).toEqual(['The disk is full.'])
    fail = false
    writes.hold('Board.canvas', 2)
    await writes.flush()
    expect(written).toEqual([['Board.canvas', 2]])
  })
})

describe('writes held back, for any changes and flushes', () => {
  it('leave every file with the last data held for it, written once a flush is done', async () => {
    const step = fc.oneof(
      fc.record({ relPath: fc.constantFrom('A.canvas', 'B.canvas', 'C.canvas'), data: fc.integer() }),
      fc.constant('flush' as const),
      fc.integer({ min: 0, max: 900 })
    )
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 30 }), async (steps) => {
        written = []
        const writes = landing()
        const last = new Map<string, number>()
        for (const next of steps) {
          if (next === 'flush') await writes.flush()
          else if (typeof next === 'number') await vi.advanceTimersByTimeAsync(next)
          else {
            writes.hold(next.relPath, next.data)
            last.set(next.relPath, next.data)
          }
        }
        await writes.flush()
        const onDisk = new Map(written)
        expect(onDisk).toEqual(last)
      })
    )
  })
})
