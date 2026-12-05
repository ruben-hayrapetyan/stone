import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { EMPTY_LOG, MAX_ENTRIES, clearLog, logToast, markSeen, timeOf } from '../../src/renderer/src/lib/notification-log'

const at = (h: number, m: number): number => new Date(2026, 11, 4, h, m).getTime()

describe('the notification log', () => {
  it('keeps each toast with its time and tone, newest first, and counts it as unseen', () => {
    let log = logToast(EMPTY_LOG, { message: 'Saved', tone: 'success' }, at(9, 5))
    log = logToast(log, { message: 'No server', tone: 'error' }, at(9, 7))
    expect(log.entries.map((e) => [e.message, e.tone, e.at, e.count])).toEqual([
      ['No server', 'error', at(9, 7), 1],
      ['Saved', 'success', at(9, 5), 1]
    ])
    expect(log.unseen).toBe(2)
  })

  it('counts a toast said again straight after as one entry, at its latest time', () => {
    let log = logToast(EMPTY_LOG, { message: 'Offline', tone: 'error' }, at(9, 0))
    log = logToast(log, { message: 'Offline', tone: 'error' }, at(9, 3))
    expect(log.entries).toEqual([{ id: 1, message: 'Offline', tone: 'error', at: at(9, 3), count: 2 }])
    expect(log.unseen).toBe(1)
  })

  it('adds a new entry when the same message comes after another one', () => {
    let log = logToast(EMPTY_LOG, { message: 'A', tone: 'info' }, 1)
    log = logToast(log, { message: 'B', tone: 'info' }, 2)
    log = logToast(log, { message: 'A', tone: 'info' }, 3)
    expect(log.entries.map((e) => e.message)).toEqual(['A', 'B', 'A'])
  })

  it('keeps only the latest hundred', () => {
    let log = EMPTY_LOG
    for (let i = 0; i < MAX_ENTRIES + 5; i++) log = logToast(log, { message: `m${i}`, tone: 'info' }, i)
    expect(log.entries).toHaveLength(MAX_ENTRIES)
    expect(log.entries[0].message).toBe(`m${MAX_ENTRIES + 4}`)
    expect(log.unseen).toBe(MAX_ENTRIES)
  })

  it('has nothing unseen once looked at, and nothing at all once cleared', () => {
    const log = logToast(EMPTY_LOG, { message: 'A', tone: 'info' }, 1)
    expect(markSeen(log)).toEqual({ ...log, unseen: 0 })
    expect(markSeen(markSeen(log)).unseen).toBe(0)
    expect(clearLog(log)).toEqual({ ...EMPTY_LOG, nextId: log.nextId })
  })

  it('shows a time as hours and minutes', () => {
    expect(timeOf(at(9, 5))).toBe('09:05')
    expect(timeOf(at(21, 30))).toBe('21:30')
  })
})

describe('the notification log, for any run of toasts', () => {
  it('never holds more than a hundred, never has more unseen than it holds, and gives each entry its own id', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.constantFrom('A', 'B', 'C'), fc.boolean()), { maxLength: 250 }), (steps) => {
        let log = EMPTY_LOG
        steps.forEach(([message, look], i) => {
          log = logToast(log, { message, tone: 'info' }, i)
          if (look) log = markSeen(log)
        })
        expect(log.entries.length).toBeLessThanOrEqual(MAX_ENTRIES)
        expect(log.unseen).toBeLessThanOrEqual(log.entries.length)
        expect(new Set(log.entries.map((e) => e.id)).size).toBe(log.entries.length)
      })
    )
  })
})
