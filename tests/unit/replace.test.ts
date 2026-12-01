import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { countMatches, replaceIn, undoable } from '../../src/main/vault/replace'

const plain = (text: string, flags = 'gi') => new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), flags)

describe('countMatches', () => {
  it('counts every match in the note, not the first few', () => {
    const text = Array.from({ length: 160 }, () => 'maybe').join(' ')
    expect(countMatches(text, plain('maybe'))).toBe(160)
  })

  it('counts several on one line and across lines', () => {
    expect(countMatches('a maybe maybe\nmaybe', plain('maybe'))).toBe(3)
  })

  it('counts nothing when nothing matches', () => {
    expect(countMatches('nothing here', plain('maybe'))).toBe(0)
  })

  it('works whatever state a shared pattern was left in', () => {
    const matcher = plain('a')
    matcher.lastIndex = 5
    expect(countMatches('a a a', matcher)).toBe(3)
  })
})

describe('replaceIn', () => {
  it('replaces every match and says how many', () => {
    expect(replaceIn('maybe, Maybe, MAYBE', plain('maybe'), 'perhaps', false)).toEqual({ after: 'perhaps, perhaps, perhaps', count: 3 })
  })

  it('takes a plain replacement literally, $ signs included', () => {
    expect(replaceIn('cost: X', plain('X'), '$& and $1', false)).toEqual({ after: 'cost: $& and $1', count: 1 })
  })

  it('lets a regex replacement use its groups', () => {
    expect(replaceIn('2026-11-30', /(\d+)-(\d+)-(\d+)/g, '$3/$2/$1', true)).toEqual({ after: '30/11/2026', count: 1 })
  })

  it('leaves a note with no match untouched', () => {
    expect(replaceIn('nothing', plain('maybe'), 'x', false)).toEqual({ after: 'nothing', count: 0 })
  })
})

describe('undoable', () => {
  const change = { relPath: 'a.md', before: 'maybe', after: 'perhaps' }

  it('can undo a note still as the replace left it', () => {
    expect(undoable('perhaps', change)).toBe(true)
  })

  it('will not undo over an edit made since', () => {
    expect(undoable('perhaps, and more', change)).toBe(false)
  })
})

const word = fc.constantFrom('maybe', 'cat', 'a', 'x y')
const textWith = fc.array(fc.oneof(word, fc.constantFrom(' ', '\n', ', ', 'other')), { maxLength: 40 }).map((parts) => parts.join(''))

describe('replacing, for any text, query and replacement', () => {
  it('replaces exactly as many as it counts, and changes nothing when there are none', () => {
    fc.assert(
      fc.property(textWith, word, fc.constantFrom('perhaps', '$&', '$1', ''), (text, query, replacement) => {
        const matcher = plain(query)
        const { after, count } = replaceIn(text, matcher, replacement, false)
        expect(count).toBe(countMatches(text, matcher))
        if (count === 0) expect(after).toBe(text)
      })
    )
  })

  it('can always be undone straight away, giving back the exact text', () => {
    fc.assert(
      fc.property(textWith, word, fc.string({ maxLength: 6 }), (text, query, replacement) => {
        const { after } = replaceIn(text, plain(query), replacement, false)
        const change = { relPath: 'n.md', before: text, after }
        expect(undoable(after, change)).toBe(true)
        expect(change.before).toBe(text)
      })
    )
  })

  it('inserts a plain replacement exactly once per match', () => {
    fc.assert(
      fc.property(textWith, word, fc.string({ minLength: 1, maxLength: 4 }), (text, query, replacement) => {
        const marker = `\u0000${replacement}\u0000`
        const { after, count } = replaceIn(text, plain(query), marker, false)
        expect(after.split(marker).length - 1).toBe(count)
      })
    )
  })
})
