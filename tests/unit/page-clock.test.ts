import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { currentTick, onEveryTick } from '../../src/renderer/src/lib/page-clock'

const at = (time: string): number => new Date(`2026-12-15T${time}`).getTime()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(at('22:32:47'))
})

afterEach(() => {
  vi.useRealTimers()
})

describe('currentTick', () => {
  it('is the start of the ten seconds, the same for every read in them', () => {
    expect(currentTick()).toBe(at('22:32:40'))
    vi.setSystemTime(at('22:32:49.999'))
    expect(currentTick()).toBe(at('22:32:40'))
    vi.setSystemTime(at('22:32:50'))
    expect(currentTick()).toBe(at('22:32:50'))
  })
})

describe('onEveryTick', () => {
  it('calls a listener as each ten seconds start and not before', () => {
    const listener = vi.fn()
    const stop = onEveryTick(listener)
    vi.advanceTimersByTime(2_999)
    expect(listener).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(currentTick()).toBe(at('22:32:50'))
    vi.advanceTimersByTime(60_000)
    expect(listener).toHaveBeenCalledTimes(7)
    stop()
  })

  it('serves every listener with one timer, and leaves none once the last has gone', () => {
    const first = vi.fn()
    const second = vi.fn()
    const stopFirst = onEveryTick(first)
    const stopSecond = onEveryTick(second)
    expect(vi.getTimerCount()).toBe(1)
    stopFirst()
    vi.advanceTimersByTime(10_000)
    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
    stopSecond()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('starts the timer again for a listener that comes after the last had gone', () => {
    onEveryTick(vi.fn())()
    const later = vi.fn()
    const stop = onEveryTick(later)
    vi.advanceTimersByTime(3_000)
    expect(later).toHaveBeenCalledTimes(1)
    stop()
  })
})
