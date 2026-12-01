import fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSaveQueue } from '../../src/renderer/src/lib/save-queue'

/** A save that finishes only when the test says so, recording what ran when. */
function controlledSaves() {
  const log: string[] = []
  const open: { key: string; finish: () => void; fail: (e: Error) => void }[] = []
  const save = (key: string): Promise<void> =>
    new Promise<void>((resolve, reject) => {
      log.push(`start ${key}`)
      open.push({
        key,
        finish: () => {
          log.push(`end ${key}`)
          resolve()
        },
        fail: (e) => {
          log.push(`fail ${key}`)
          reject(e)
        }
      })
    })
  const finishNext = async (): Promise<void> => {
    open.shift()?.finish()
    await flushMicrotasks()
  }
  return { log, open, save, finishNext }
}

async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 10; i++) await Promise.resolve()
}

function settledState(promise: Promise<unknown>): { done: boolean } {
  const state = { done: false }
  void promise.then(
    () => (state.done = true),
    () => (state.done = true)
  )
  return state
}

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('a save queue', () => {
  it('saves once, a delay after the last edit', async () => {
    const saves = controlledSaves()
    const queue = createSaveQueue(saves.save, 900)
    queue.schedule('a.md')
    vi.advanceTimersByTime(800)
    queue.schedule('a.md')
    vi.advanceTimersByTime(800)
    expect(saves.log).toEqual([])
    expect(queue.pending()).toEqual(['a.md'])
    vi.advanceTimersByTime(100)
    expect(saves.log).toEqual(['start a.md'])
    expect(queue.pending()).toEqual([])
  })

  it('saves at once when asked, and drops the waiting timer', async () => {
    const saves = controlledSaves()
    const queue = createSaveQueue(saves.save, 900)
    queue.schedule('a.md')
    const done = queue.saveNow('a.md')
    await saves.finishNext()
    await done
    vi.advanceTimersByTime(2000)
    expect(saves.log).toEqual(['start a.md', 'end a.md'])
  })

  it('flushes every note still waiting, and nothing else', async () => {
    const saves = controlledSaves()
    const queue = createSaveQueue(saves.save, 900)
    queue.schedule('a.md')
    queue.schedule('b.md')
    const flushed = settledState(queue.flush())
    expect(saves.log).toEqual(['start a.md', 'start b.md'])
    await saves.finishNext()
    expect(flushed.done).toBe(false)
    await saves.finishNext()
    expect(flushed.done).toBe(true)
  })

  it('flushes nothing when nothing waits', async () => {
    const saves = controlledSaves()
    await createSaveQueue(saves.save, 900).flush()
    expect(saves.log).toEqual([])
  })

  it('waits on flush for a save that had already started, so nothing writes after it', async () => {
    const saves = controlledSaves()
    const queue = createSaveQueue(saves.save, 900)
    queue.schedule('a.md')
    vi.advanceTimersByTime(900)
    expect(saves.log).toEqual(['start a.md'])
    const flushed = settledState(queue.flush())
    await flushMicrotasks()
    expect(flushed.done).toBe(false)
    await saves.finishNext()
    expect(flushed.done).toBe(true)
  })

  it('never runs two saves of one note at once, so an older text cannot land last', async () => {
    const saves = controlledSaves()
    const queue = createSaveQueue(saves.save, 900)
    queue.schedule('a.md')
    vi.advanceTimersByTime(900)
    void queue.saveNow('a.md')
    await flushMicrotasks()
    expect(saves.log).toEqual(['start a.md'])
    await saves.finishNext()
    expect(saves.log).toEqual(['start a.md', 'end a.md', 'start a.md'])
  })

  it('saves different notes side by side', async () => {
    const saves = controlledSaves()
    const queue = createSaveQueue(saves.save, 900)
    void queue.saveNow('a.md')
    void queue.saveNow('b.md')
    await flushMicrotasks()
    expect(saves.log).toEqual(['start a.md', 'start b.md'])
  })

  it('reports a failed save to whoever asked for it, and carries on with the next', async () => {
    const saves = controlledSaves()
    const queue = createSaveQueue(saves.save, 900)
    const first = queue.saveNow('a.md')
    const second = queue.saveNow('a.md')
    saves.open.shift()!.fail(new Error('disk full'))
    await expect(first).rejects.toThrow('disk full')
    await flushMicrotasks()
    await saves.finishNext()
    await expect(second).resolves.toBeUndefined()
  })

  it('reports a save that throws before it starts like any other failure', async () => {
    const queue = createSaveQueue(() => {
      throw new Error('no vault')
    }, 900)
    await expect(queue.saveNow('a.md')).rejects.toThrow('no vault')
    await expect(queue.flush()).resolves.toBeUndefined()
  })

  it('lets a flush finish when a save fails, and a failed timed save is not left unhandled', async () => {
    const saves = controlledSaves()
    const queue = createSaveQueue(saves.save, 900)
    queue.schedule('a.md')
    vi.advanceTimersByTime(900)
    const flushed = queue.flush()
    saves.open.shift()!.fail(new Error('disk full'))
    await expect(flushed).resolves.toBeUndefined()
  })
})

type Step =
  | { op: 'edit'; key: string }
  | { op: 'wait'; ms: number }
  | { op: 'saveNow'; key: string }
  | { op: 'finish' }

const key = fc.constantFrom('a.md', 'b.md', 'c.md')
const step: fc.Arbitrary<Step> = fc.oneof(
  fc.record({ op: fc.constant('edit' as const), key }),
  fc.record({ op: fc.constant('wait' as const), ms: fc.integer({ min: 0, max: 1500 }) }),
  fc.record({ op: fc.constant('saveNow' as const), key }),
  fc.constant({ op: 'finish' as const })
)

describe('a save queue, for any edits, waits and saves', () => {
  it('never overlaps saves of one note, and a flush leaves every edit written and nothing running', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 30 }), async (steps) => {
        const saves = controlledSaves()
        const queue = createSaveQueue(saves.save, 900)
        const running = new Map<string, number>()
        const lastEdit = new Map<string, number>()
        const lastStart = new Map<string, number>()
        let clock = 0
        const observe = (): void => {
          for (const entry of saves.log.splice(0)) {
            const [what, k] = entry.split(' ')
            if (what === 'start') {
              expect(running.get(k) ?? 0).toBe(0)
              running.set(k, 1)
              lastStart.set(k, clock)
            } else running.set(k, 0)
          }
        }
        for (const s of steps) {
          if (s.op === 'edit') {
            clock++
            lastEdit.set(s.key, clock)
            queue.schedule(s.key)
          } else if (s.op === 'wait') vi.advanceTimersByTime(s.ms)
          else if (s.op === 'saveNow') void queue.saveNow(s.key).catch(() => undefined)
          else await saves.finishNext()
          await flushMicrotasks()
          observe()
        }
        clock++
        const flushed = settledState(queue.flush())
        for (let i = 0; i < 40 && !flushed.done; i++) {
          await flushMicrotasks()
          observe()
          await saves.finishNext()
          observe()
        }
        expect(flushed.done).toBe(true)
        expect([...running.values()].every((n) => n === 0)).toBe(true)
        expect(queue.pending()).toEqual([])
        for (const [k, edited] of lastEdit) expect(lastStart.get(k)).toBeGreaterThanOrEqual(edited)
      }),
      { numRuns: 200 }
    )
  })
})
