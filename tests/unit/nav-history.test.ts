import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { HISTORY_LIMIT, startHistory, step, visit, type NavHistory, type Place } from '../../src/renderer/src/lib/nav-history'

const at = (relPath: string, line: number | null = null): Place => ({ relPath, line })

describe('visit', () => {
  it('pushes another note, remembering the line the caret was on in the one left', () => {
    const h = visit(startHistory('A.md'), at('B.md'), 12)
    expect(h).toEqual({ history: [at('A.md', 12), at('B.md')], index: 1 })
  })

  it('keeps the line already remembered when the caret is not known', () => {
    const h = visit({ history: [at('A.md', 4)], index: 0 }, at('B.md'), null)
    expect(h.history[0]).toEqual(at('A.md', 4))
  })

  it('records a jump inside the same note, so Back returns to where the caret was', () => {
    const h = visit(startHistory('A.md'), at('A.md', 40), 3)
    expect(h).toEqual({ history: [at('A.md', 3), at('A.md', 40)], index: 1 })
  })

  it('records nothing for opening the note already shown, or a jump to the line the caret is on', () => {
    const start = startHistory('A.md')
    expect(visit(start, at('A.md'), 7)).toBe(start)
    expect(visit(start, at('A.md', 7), 7)).toBe(start)
  })

  it('drops the forward places, as a browser does', () => {
    const back: NavHistory = { history: [at('A.md'), at('B.md'), at('C.md')], index: 0 }
    expect(visit(back, at('D.md'), null)).toEqual({ history: [at('A.md'), at('D.md')], index: 1 })
  })

  it('forgets the oldest places past the limit', () => {
    let h = startHistory('0.md')
    for (let i = 1; i <= HISTORY_LIMIT + 5; i++) h = visit(h, at(`${i}.md`), null)
    expect(h.history).toHaveLength(HISTORY_LIMIT)
    expect(h.history[0].relPath).toBe('6.md')
    expect(h.index).toBe(HISTORY_LIMIT - 1)
  })
})

describe('step', () => {
  const two = visit(startHistory('A.md'), at('B.md'), 5)

  it('goes back a place, remembering where the caret was so Forward returns there', () => {
    expect(step(two, -1, 9)).toEqual({ history: [at('A.md', 5), at('B.md', 9)], index: 0 })
  })

  it('goes forward a place', () => {
    const back = step(two, -1, null)!
    expect(step(back, 1, 2)).toEqual({ history: [at('A.md', 2), at('B.md')], index: 1 })
  })

  it('has nowhere to go past either end', () => {
    expect(step(two, 1, null)).toBeNull()
    expect(step(startHistory('A.md'), -1, null)).toBeNull()
  })
})

describe('nav history, for any visits and steps', () => {
  const action = fc.oneof(
    fc.record({ kind: fc.constant('visit' as const), note: fc.constantFrom('A.md', 'B.md', 'C.md'), line: fc.option(fc.nat(50), { nil: null }), from: fc.option(fc.nat(50), { nil: null }) }),
    fc.record({ kind: fc.constant('step' as const), by: fc.constantFrom(-1 as const, 1 as const), from: fc.option(fc.nat(50), { nil: null }) })
  )

  it('keeps the index on a place, within the limit, and Back then Forward lands where it started', () => {
    fc.assert(
      fc.property(fc.array(action, { maxLength: 120 }), (actions) => {
        let h = startHistory('A.md')
        for (const a of actions) {
          h = a.kind === 'visit' ? visit(h, at(a.note, a.line), a.from) : (step(h, a.by, a.from) ?? h)
          expect(h.index).toBeGreaterThanOrEqual(0)
          expect(h.index).toBeLessThan(h.history.length)
          expect(h.history.length).toBeLessThanOrEqual(HISTORY_LIMIT)
        }
        const back = step(h, -1, null)
        if (back) expect(step(back, 1, null)!.history[h.index].relPath).toBe(h.history[h.index].relPath)
      })
    )
  })
})
