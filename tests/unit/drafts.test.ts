/**
 * Typing held in a field until it is left: a table cell's, a canvas text card's, a view cell's (third audit, editor 1
 * and canvas-views 2). Each was written only when its field lost focus, and ⌘W, ⌘S, a key to another view and Quit
 * take no focus from it, so what was typed was lost. A held draft is written before any of them.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { holdDraft, writeDrafts, type Draft } from '../../src/renderer/src/lib/drafts'

describe('a draft held in a field (third audit, editor 1 and canvas-views 2)', () => {
  it('is written by writeDrafts, once', () => {
    const written: string[] = []
    holdDraft(() => written.push('cell'))
    writeDrafts()
    writeDrafts()
    expect(written).toEqual(['cell'])
  })

  it('is written once when its field writes it, and then no more', () => {
    const written: string[] = []
    const draft = holdDraft(() => written.push('card'))
    draft.write()
    draft.write()
    writeDrafts()
    expect(written).toEqual(['card'])
  })

  it('is not written once dropped, as when its field was left unchanged', () => {
    const written: string[] = []
    holdDraft(() => written.push('dropped')).drop()
    writeDrafts()
    expect(written).toEqual([])
  })

  it('is written in the order held, beside others', () => {
    const written: string[] = []
    holdDraft(() => written.push('first'))
    holdDraft(() => written.push('second'))
    writeDrafts()
    expect(written).toEqual(['first', 'second'])
  })

  it('leaves for later a draft held while the others are written, as a redrawn table holds its cell again', () => {
    const written: string[] = []
    holdDraft(() => {
      written.push('cell')
      holdDraft(() => written.push('cell again'))
    })
    writeDrafts()
    expect(written).toEqual(['cell'])
    writeDrafts()
    expect(written).toEqual(['cell', 'cell again'])
  })
})

describe('drafts held, written and dropped, for any order', () => {
  type Step = { kind: 'hold' } | { kind: 'write' | 'drop'; which: number } | { kind: 'all' }
  const step: fc.Arbitrary<Step> = fc.oneof(
    fc.constant({ kind: 'hold' as const }),
    fc.record({ kind: fc.constantFrom('write' as const, 'drop' as const), which: fc.nat(5) }),
    fc.constant({ kind: 'all' as const })
  )

  it('writes each once if it was held when written, and never otherwise', () => {
    fc.assert(
      fc.property(fc.array(step, { maxLength: 30 }), (steps) => {
        writeDrafts()
        const drafts: { draft: Draft; held: boolean; writes: number; expected: number }[] = []
        const written = (entry: (typeof drafts)[number]): void => {
          if (entry.held) entry.expected = 1
          entry.held = false
        }
        for (const one of steps) {
          if (one.kind === 'hold') {
            const entry = { draft: holdDraft(() => entry.writes++), held: true, writes: 0, expected: 0 }
            drafts.push(entry)
          } else if (one.kind === 'all') {
            writeDrafts()
            drafts.forEach(written)
          } else if (drafts.length > 0) {
            const entry = drafts[one.which % drafts.length]
            entry.draft[one.kind]()
            if (one.kind === 'write') written(entry)
            else entry.held = false
          }
        }
        expect(drafts.map((entry) => entry.writes)).toEqual(drafts.map((entry) => entry.expected))
      })
    )
  })
})
