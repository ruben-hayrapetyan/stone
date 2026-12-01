import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { SUGGESTION_LIMIT, moveHighlight, pickSuggestions } from '../../src/renderer/src/lib/suggest'

const MODELS = ['sonnet', 'opus', 'fable', 'haiku']

describe('pickSuggestions', () => {
  it('offers every option, in its order, before anything is typed', () => {
    expect(pickSuggestions('', MODELS)).toEqual(MODELS)
    expect(pickSuggestions('   ', MODELS)).toEqual(MODELS)
  })

  it('puts a name that starts with what was typed before one that only contains it', () => {
    expect(pickSuggestions('o', MODELS)).toEqual(['opus', 'sonnet'])
  })

  it('ignores case', () => {
    expect(pickSuggestions('HA', MODELS)).toEqual(['haiku'])
  })

  it('offers nothing when nothing matches', () => {
    expect(pickSuggestions('gpt', MODELS)).toEqual([])
  })

  it('leaves out the option already typed in full, which there is no point picking', () => {
    expect(pickSuggestions('opus', MODELS)).toEqual([])
    expect(pickSuggestions('Opus ', MODELS)).toEqual([])
  })

  it('offers each option once, whatever its case', () => {
    expect(pickSuggestions('s', ['status', 'Status', 'source'])).toEqual(['status', 'source'])
  })

  it('stops at the limit', () => {
    const many = Array.from({ length: 30 }, (_, i) => `key${i}`)
    expect(pickSuggestions('key', many)).toHaveLength(SUGGESTION_LIMIT)
    expect(pickSuggestions('key', many, 3)).toEqual(['key0', 'key1', 'key2'])
  })
})

describe('moveHighlight', () => {
  it('starts at the top going down, and at the bottom going up', () => {
    expect(moveHighlight(null, 1, 4)).toBe(0)
    expect(moveHighlight(null, -1, 4)).toBe(3)
  })

  it('steps and wraps around', () => {
    expect(moveHighlight(1, 1, 4)).toBe(2)
    expect(moveHighlight(3, 1, 4)).toBe(0)
    expect(moveHighlight(0, -1, 4)).toBe(3)
  })

  it('has nothing to highlight in an empty list', () => {
    expect(moveHighlight(null, 1, 0)).toBeNull()
    expect(moveHighlight(2, -1, 0)).toBeNull()
  })

  it('brings a highlight left past the end of a list that shrank back into it', () => {
    expect(moveHighlight(7, 1, 3)).toBe(0)
    expect(moveHighlight(7, -1, 3)).toBe(2)
  })
})

const option = fc.stringMatching(/^[A-Za-z][A-Za-z -]{0,9}$/)

describe('suggestions, for any options and typing', () => {
  it('are options that contain every typed word, each once, never the typed text itself, within the limit', () => {
    fc.assert(
      fc.property(fc.array(option, { maxLength: 20 }), fc.string({ maxLength: 6 }), fc.integer({ min: 1, max: 10 }), (options, typed, limit) => {
        const picked = pickSuggestions(typed, options, limit)
        expect(picked.length).toBeLessThanOrEqual(limit)
        expect(new Set(picked.map((p) => p.toLowerCase())).size).toBe(picked.length)
        for (const p of picked) {
          expect(options).toContain(p)
          expect(p.toLowerCase()).not.toBe(typed.trim().toLowerCase())
          for (const word of typed.trim().toLowerCase().split(/\s+/)) expect(p.toLowerCase()).toContain(word)
        }
      })
    )
  })

  it('include every option that starts with what was typed, when there is room', () => {
    fc.assert(
      fc.property(fc.array(option, { maxLength: 6 }), fc.stringMatching(/^[a-z]{1,2}$/), (options, typed) => {
        const picked = pickSuggestions(typed, options, 50).map((p) => p.toLowerCase())
        for (const o of options) {
          const lower = o.toLowerCase()
          if (lower.startsWith(typed) && lower !== typed) expect(picked).toContain(lower)
        }
      })
    )
  })
})

describe('the highlight, for any moves', () => {
  it('is always on a row of the list, or nowhere when it is empty', () => {
    fc.assert(
      fc.property(fc.nat(12), fc.array(fc.constantFrom<1 | -1>(1, -1), { maxLength: 30 }), fc.option(fc.nat(20), { nil: null }), (count, moves, start) => {
        let at = start
        for (const delta of moves) {
          at = moveHighlight(at, delta, count)
          if (count === 0) expect(at).toBeNull()
          else {
            expect(at).not.toBeNull()
            expect(at!).toBeGreaterThanOrEqual(0)
            expect(at!).toBeLessThan(count)
          }
        }
      })
    )
  })

  it('comes back where it was after a full lap', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12 }), fc.nat(11), fc.constantFrom<1 | -1>(1, -1), (count, start, delta) => {
        const from = start % count
        let at: number | null = from
        for (let i = 0; i < count; i++) at = moveHighlight(at, delta, count)
        expect(at).toBe(from)
      })
    )
  })
})
