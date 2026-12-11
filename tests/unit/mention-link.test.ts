import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { linkFirstMention, mentionNames, mentionPattern } from '../../src/shared/mention-link'

describe('mentionNames', () => {
  it('names a note by its file name, its heading and its aliases', () => {
    expect(mentionNames('Plans/Second.md', 'Two words', ['Runner up'])).toEqual(['Second', 'Two words', 'Runner up'])
  })

  it('leaves out names shorter than three letters, blanks and repeats', () => {
    expect(mentionNames('Go.md', '  Second ', ['', 'second', 'ab'])).toEqual(['Second'])
  })
})

describe('mentionPattern', () => {
  it('finds a name standing as a word, whatever its case, and not inside a word or a link', () => {
    const pattern = mentionPattern(['Second'])
    expect(pattern.test('see second today')).toBe(true)
    expect(pattern.test('seconds later')).toBe(false)
    expect(pattern.test('see [[Second]]')).toBe(false)
  })

  it('reads a name with symbols in it as plain text', () => {
    expect(mentionPattern(['C++ (draft)']).test('the C++ (draft) notes')).toBe(true)
    expect(mentionPattern(['C++ (draft)']).test('the CCC draft notes')).toBe(false)
  })
})

describe('linkFirstMention', () => {
  it('links a mention of the file name, keeping the rest of the line and its indent (decision 183)', () => {
    expect(linkFirstMention('  - see Second for the rest', ['Second', 'Two'])).toBe('  - see [[Second]] for the rest')
  })

  it('links a mention of the heading or an alias as it was typed', () => {
    expect(linkFirstMention('about two, mostly', ['Second', 'Two'])).toBe('about [[two]], mostly')
    expect(linkFirstMention('the Runner up won', ['Second', 'Runner up'])).toBe('the [[Runner up]] won')
  })

  it('links the longer of two names that start alike', () => {
    expect(linkFirstMention('use Plan B now', ['Plan', 'Plan B'])).toBe('use [[Plan B]] now')
  })

  it('links only the first mention, past one that is already a link', () => {
    expect(linkFirstMention('[[Second]] then Second and Second', ['Second'])).toBe('[[Second]] then [[Second]] and Second')
  })

  it('keeps a long line whole', () => {
    const tail = ' word'.repeat(80)
    expect(linkFirstMention(`Second${tail}`, ['Second'])).toBe(`[[Second]]${tail}`)
  })

  it('gives nothing when the line names none of the names', () => {
    expect(linkFirstMention('seconds later', ['Second'])).toBeNull()
    expect(linkFirstMention('anything', [])).toBeNull()
  })
})

describe('linkFirstMention, for any line', () => {
  const name = fc.constantFrom('Second', 'Two', 'Plan', 'Plan B', 'C++')
  const piece = fc.constantFrom('Second', 'two', 'plan b', 'Plan', 'c++', 'x', ' ', '  ', '-', '[[', ']]', 'é', '\t')

  it('adds one [[ and one ]] around a name and changes nothing else', () => {
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 12 }).map((p) => p.join('')), fc.uniqueArray(name, { maxLength: 4 }), (line, names) => {
        const linked = linkFirstMention(line, names)
        if (linked === null) return
        // Every name begins with a letter, so the lines first differ where [[ went in.
        let start = 0
        while (linked[start] === line[start]) start++
        const end = linked.indexOf(']]', start + 2)
        const inner = linked.slice(start + 2, end)
        expect(linked.slice(start, start + 2)).toBe('[[')
        expect(names.some((n) => n.toLowerCase() === inner.toLowerCase())).toBe(true)
        expect(linked.slice(0, start) + inner + linked.slice(end + 2)).toBe(line)
      })
    )
  })
})
