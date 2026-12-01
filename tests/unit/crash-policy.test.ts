import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { CRASH_LIMIT, CRASH_WINDOW_MS, crashNotice, respondToCrash } from '../../src/main/crash-policy'

describe('respondToCrash', () => {
  it('reloads a window whose page crashed', () => {
    expect(respondToCrash('crashed', [], 1000)).toEqual({ action: 'reload', recent: [1000] })
  })

  it('leaves alone a page that ended on purpose', () => {
    expect(respondToCrash('clean-exit', [500], 1000)).toEqual({ action: 'ignore', recent: [500] })
  })

  it('still forgets old crashes when a page ends on purpose', () => {
    expect(respondToCrash('clean-exit', [0], CRASH_WINDOW_MS + 1)).toEqual({ action: 'ignore', recent: [] })
  })

  it('stops reloading and asks once the page has crashed too often in a minute', () => {
    const recent = [1000, 2000]
    expect(respondToCrash('oom', recent, 3000)).toEqual({ action: 'ask', recent: [1000, 2000, 3000] })
  })

  it('forgets crashes older than a minute', () => {
    expect(respondToCrash('crashed', [0, 1], CRASH_WINDOW_MS + 2)).toEqual({ action: 'reload', recent: [CRASH_WINDOW_MS + 2] })
  })

  it('counts a crash exactly a minute old', () => {
    expect(respondToCrash('crashed', [0, 1], CRASH_WINDOW_MS).action).toBe('ask')
  })
})

describe('crashNotice', () => {
  it('says what happened in plain words, and that unsaved edits may be gone', () => {
    expect(crashNotice('crashed')).toBe('The window crashed and was reloaded. Edits made in the second before may be lost.')
    expect(crashNotice('oom')).toBe('The window ran out of memory and was reloaded. Edits made in the second before may be lost.')
    expect(crashNotice('killed')).toBe('The window was stopped by the system and was reloaded. Edits made in the second before may be lost.')
    expect(crashNotice('launch-failed')).toBe('The window crashed and was reloaded. Edits made in the second before may be lost.')
  })
})

const reasons = fc.constantFrom('clean-exit', 'abnormal-exit', 'killed', 'crashed', 'oom', 'launch-failed', 'integrity-failure')

describe('crash responses, for any run of crashes', () => {
  it('never reload the limit or more within a minute between asks, and keep only the last minute', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(reasons, fc.integer({ min: 0, max: 30_000 })), { maxLength: 30 }), (events) => {
        let recent: number[] = []
        let now = 0
        const reloads: number[] = []
        for (const [reason, gap] of events) {
          now += gap
          const response = respondToCrash(reason, recent, now)
          if (response.action === 'reload') reloads.push(now)
          // Asking hands the choice to the user; a Reopen starts the count again.
          if (response.action === 'ask') {
            recent = []
            reloads.length = 0
          } else recent = response.recent
          expect(response.recent.every((t) => now - t <= CRASH_WINDOW_MS)).toBe(true)
          expect(response.action === 'ignore').toBe(reason === 'clean-exit')
        }
        for (const t of reloads) expect(reloads.filter((r) => r > t - CRASH_WINDOW_MS && r <= t).length).toBeLessThan(CRASH_LIMIT)
      })
    )
  })
})
