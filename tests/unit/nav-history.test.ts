import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  HISTORY_LIMIT, placeThere, startHistory, step, visit, type NavHistory, type Place
} from '../../src/renderer/src/lib/nav-history'

const at = (relPath: string, line: number | null = null): Place => ({ relPath, line })
/** Every place is still in the vault. */
const there = (): boolean => true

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
    expect(step(two, -1, 9, there)).toEqual({ history: [at('A.md', 5), at('B.md', 9)], index: 0 })
  })

  it('goes forward a place', () => {
    const back = step(two, -1, null, there)!
    expect(step(back, 1, 2, there)).toEqual({ history: [at('A.md', 2), at('B.md')], index: 1 })
  })

  it('has nowhere to go past either end', () => {
    expect(step(two, 1, null, there)).toBeNull()
    expect(step(startHistory('A.md'), -1, null, there)).toBeNull()
  })
  // A note moved to the trash left Back on a blank split (decision 621, the fourth audit's tabs-windows 3).
  it('passes over a place whose note is no longer in the vault, either way', () => {
    const three: NavHistory = { history: [at('A.md', 1), at('Gone.md', 2), at('C.md', 3)], index: 2 }
    const kept = (relPath: string): boolean => relPath !== 'Gone.md'
    const back = step(three, -1, null, kept)!
    expect(back.index).toBe(0)
    expect(step(back, 1, null, kept)!.index).toBe(2)
  })

  it('has nowhere to go when every place that way is gone', () => {
    const h: NavHistory = { history: [at('Gone.md'), at('Also gone.md'), at('C.md')], index: 2 }
    expect(step(h, -1, null, (relPath) => relPath === 'C.md')).toBeNull()
  })
})

// Back and Forward are greyed out with nowhere to go, which is a step past the gone notes (decision 670).
describe('placeThere', () => {
  const notes = [{ relPath: 'A.md' }, { relPath: 'Docs/B.md' }]

  it('keeps a note still in the vault and passes over one that is not', () => {
    const there = placeThere(notes)
    expect(there('Docs/B.md')).toBe(true)
    expect(there('Gone.md')).toBe(false)
    expect(there('gone.MD')).toBe(false)
  })

  it('keeps a file other than a note, which the vault’s list does not hold', () => {
    expect(placeThere(notes)('tool.py')).toBe(true)
    expect(placeThere(notes)('doc:/papers/spec.pdf')).toBe(true)
  })

  it('reads a list once, however often the buttons ask', () => {
    expect(placeThere(notes)).toBe(placeThere(notes))
    expect(placeThere([...notes])).not.toBe(placeThere(notes))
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
          h = a.kind === 'visit' ? visit(h, at(a.note, a.line), a.from) : (step(h, a.by, a.from, there) ?? h)
          expect(h.index).toBeGreaterThanOrEqual(0)
          expect(h.index).toBeLessThan(h.history.length)
          expect(h.history.length).toBeLessThanOrEqual(HISTORY_LIMIT)
        }
        const back = step(h, -1, null, there)
        if (back) expect(step(back, 1, null, there)!.history[h.index].relPath).toBe(h.history[h.index].relPath)
      })
    )
  })

  it('never lands on a place whose note is gone', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom('A.md', 'B.md', 'C.md'), { minLength: 1, maxLength: 20 }),
        fc.nat(),
        fc.constantFrom(-1 as const, 1 as const),
        fc.subarray(['A.md', 'B.md', 'C.md']),
        (notes, start, by, gone) => {
          const h: NavHistory = { history: notes.map((note) => at(note)), index: start % notes.length }
          const moved = step(h, by, null, (relPath) => !gone.includes(relPath))
          if (moved) expect(gone).not.toContain(moved.history[moved.index].relPath)
        }
      )
    )
  })
})
