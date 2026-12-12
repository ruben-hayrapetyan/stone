import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { linkFirstMention, mentionLines, mentionNames, mentionPattern } from '../../src/shared/mention-link'
import { visibleText } from '../../src/shared/visible-text'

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

describe('a name in any alphabet (decision 276)', () => {
  it('is a mention standing as a word, and not inside a longer word', () => {
    const pattern = mentionPattern(['Ереван'])
    expect(pattern.test('в Ереван, затем')).toBe(true)
    expect(pattern.test('к Еревану')).toBe(false)
    expect(mentionPattern(['Երևան']).test('Երևանում')).toBe(false)
    expect(mentionPattern(['Café']).test('the cafés')).toBe(false)
    expect(mentionPattern(['Rome']).test('Romé')).toBe(false)
    expect(mentionPattern(['Rome']).test('éRome')).toBe(false)
  })

  it('is linked where it stands whole, past the word it begins', () => {
    expect(linkFirstMention('Еревану, а потом Ереван.', ['Ереван'])).toBe('Еревану, а потом [[Ереван]].')
  })

  it('is listed only on the lines where it stands whole', () => {
    expect(mentionLines('Երևանում\nԵրևան է\n', ['Երևան'])).toEqual([1])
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

describe('where a name is not a mention (decision 217)', () => {
  it('passes over a name inside a link, its alias, a markdown link, a web address or inline code', () => {
    const line = '[[Alias target|shown]], [the target](x.md), https://e.org/target, `target` and target.'
    expect(linkFirstMention(line, ['Target'])).toBe(
      '[[Alias target|shown]], [the target](x.md), https://e.org/target, `target` and [[target]].'
    )
  })

  it('gives nothing when every mention is inside a link, which Link would have broken', () => {
    expect(linkFirstMention('Go [[Alias target|shown words]].', ['Target'])).toBeNull()
  })

  it('names the lines of prose that mention a name, not the frontmatter, code blocks or %% blocks', () => {
    const raw = '---\ntitle: Target\n---\nTarget here.\n```\nTarget\n```\n%%\nTarget\n%%\nSee [[Target]], then target.'
    expect(mentionLines(raw, ['Target'])).toEqual([3, 10])
    expect(mentionLines('Target', [])).toEqual([])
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

describe('linkFirstMention beside inline code (decision 235)', () => {
  it('links the mention after a code span holding `[[` or `%%`', () => {
    expect(linkFirstMention('`[[`a Second`]]', ['Second'])).toBe('`[[`a [[Second]]`]]')
    expect(linkFirstMention('`Second%%`a Second`%%', ['Second'])).toBe('`Second%%`a [[Second]]`%%')
    expect(linkFirstMention('%%[[%%Second|]]', ['Second'])).toBe('%%[[%%[[Second]]|]]')
  })
})

describe('linkFirstMention, for any line with links in it (decision 217)', () => {
  const piece = fc.constantFrom(
    'Second', 'x', ' ', '[[', ']]', '|', '`', '[[x Second|y]]', '[[Second]]', '`a Second`', '[a Second](x.md)',
    'https://e.org/Second', '%%'
  )
  // Links as the note shows them: a `[[` inside a code span or an aside opens none. Counted on the raw line,
  // ``"`[[`a Second`]]"`` seemed to hold a link before and after one was made (decision 235).
  const links = (text: string): number => visibleText(text).match(/\[\[[^\]]*\]\]/g)?.length ?? 0

  it('makes one more link, never one inside another', () => {
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 14 }).map((p) => p.join('')), (line) => {
        const linked = linkFirstMention(line, ['Second'])
        if (linked !== null) expect(links(linked)).toBe(links(line) + 1)
      })
    )
  })
})
