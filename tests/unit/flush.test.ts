import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { flushWindows, type FlushChannel } from '../../src/main/flush'

/** Windows that answer a flush request after a delay each (null: never), on a fake clock. */
function fakeWindows(delays: (number | null)[]) {
  let clock = 0
  const timers: { at: number; run: () => void }[] = []
  const listeners = new Set<(senderId: number) => void>()
  const asked: number[] = []
  const later = (ms: number, run: () => void) => timers.push({ at: clock + ms, run })
  const channel: FlushChannel = {
    onFlushed(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    }
  }
  const targets = delays.map((delay, id) => ({
    id,
    send() {
      asked.push(id)
      if (delay !== null) later(delay, () => listeners.forEach((l) => l(id)))
    }
  }))
  const setTimer = (run: () => void, ms: number) => {
    later(ms, run)
    return 0 as unknown as ReturnType<typeof setTimeout>
  }
  /** Run every timer in time order, as the event loop would. */
  async function runAll(): Promise<void> {
    while (timers.length > 0) {
      timers.sort((a, b) => a.at - b.at)
      const next = timers.shift()!
      clock = next.at
      next.run()
      await Promise.resolve()
    }
  }
  return { targets, channel, setTimer, runAll, asked, listeners, now: () => clock }
}

async function flushWith(delays: (number | null)[], timeoutMs: number) {
  const fake = fakeWindows(delays)
  let finishedAt: number | null = null
  let outcome: string | null = null
  const done = flushWindows(fake.targets, fake.channel, timeoutMs, fake.setTimer).then((result) => {
    finishedAt = fake.now()
    outcome = result
  })
  await fake.runAll()
  await done
  return { ...fake, finishedAt: finishedAt as number | null, outcome: outcome as string | null }
}

describe('flushWindows', () => {
  it('asks every window once and finishes when the last one has saved', async () => {
    const run = await flushWith([30, 80, 10], 1500)
    expect(run.asked).toEqual([0, 1, 2])
    expect(run.outcome).toBe('flushed')
    expect(run.finishedAt).toBe(80)
  })

  it('gives up waiting at the time limit, so a hung window cannot block the switch', async () => {
    const run = await flushWith([30, null], 1500)
    expect(run.outcome).toBe('timed out')
    expect(run.finishedAt).toBe(1500)
  })

  it('times out when the last answer lands at the same moment as the limit, since the limit was set first', async () => {
    const run = await flushWith([4], 4)
    expect(run.outcome).toBe('timed out')
    expect(run.finishedAt).toBe(4)
  })

  it('finishes at once with no windows to ask', async () => {
    const run = await flushWith([], 1500)
    expect(run.outcome).toBe('flushed')
    expect(run.finishedAt).toBe(0)
  })

  it('counts each window once, however often it answers', async () => {
    const fake = fakeWindows([null, null])
    const done = flushWindows(fake.targets, fake.channel, 1500, fake.setTimer)
    for (const listener of [...fake.listeners]) listener(0)
    for (const listener of [...fake.listeners]) listener(0)
    let settled = false
    void done.then(() => (settled = true))
    await Promise.resolve()
    expect(settled).toBe(false)
    for (const listener of [...fake.listeners]) listener(1)
    expect(await done).toBe('flushed')
  })

  it('ignores answers from windows it did not ask', async () => {
    const fake = fakeWindows([null])
    const done = flushWindows(fake.targets, fake.channel, 100, fake.setTimer)
    for (const listener of [...fake.listeners]) listener(99)
    await fake.runAll()
    expect(await done).toBe('timed out')
  })

  it('stops listening once it is done', async () => {
    const run = await flushWith([5], 1500)
    expect(run.listeners.size).toBe(0)
    const timedOut = await flushWith([null], 50)
    expect(timedOut.listeners.size).toBe(0)
  })
})

describe('flushWindows, for any windows', () => {
  it('finishes when the slowest answers, or at the time limit, whichever comes first', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.option(fc.integer({ min: 0, max: 3000 }), { nil: null }), { maxLength: 6 }),
        fc.integer({ min: 1, max: 2000 }),
        async (delays, timeoutMs) => {
          const run = await flushWith(delays, timeoutMs)
          const slowest = delays.length === 0 ? 0 : delays.some((d) => d === null) ? Infinity : Math.max(...(delays as number[]))
          // Strictly before: the time limit is set before any window is asked, so at a tie it fires first.
          const allInTime = slowest < timeoutMs
          expect(run.outcome).toBe(allInTime ? 'flushed' : 'timed out')
          expect(run.finishedAt).toBe(allInTime ? slowest : timeoutMs)
          expect(run.listeners.size).toBe(0)
        }
      )
    )
  })
})
