import fc from 'fast-check'
import matter from 'gray-matter'
import { describe, expect, it } from 'vitest'
import {
  checkboxTicked,
  flowList,
  isListValue,
  listFrontmatterKeys,
  propertyScalar,
  readFrontmatterKey,
  readFrontmatterList,
  setFrontmatterKey,
  setFrontmatterList,
  setProperty,
  yamlScalar
} from '@shared/frontmatter'

const NOTE = '---\nstatus: draft\npeople:\n  - ann\n  - bob\nsource: web\n---\n\n# Body\n'

describe('yamlScalar', () => {
  it('leaves plain words bare', () => {
    expect(yamlScalar('draft')).toBe('draft')
    expect(yamlScalar('in progress')).toBe('in progress')
  })

  it('quotes what YAML would read as something else', () => {
    expect(yamlScalar('7')).toBe("'7'")
    expect(yamlScalar('true')).toBe("'true'")
    expect(yamlScalar('#1')).toBe("'#1'")
    expect(yamlScalar('Note: see x')).toBe("'Note: see x'")
    expect(yamlScalar('a #b')).toBe("'a #b'")
    expect(yamlScalar('(:')).toBe("'(:'")
    expect(yamlScalar(' padded')).toBe("' padded'")
    expect(yamlScalar('')).toBe("''")
  })

  it('doubles a quote inside a quoted value', () => {
    expect(yamlScalar("#it's")).toBe("'#it''s'")
  })

  it('quotes a time, which YAML reads as a number in base 60, so 12:30 is not 750 (decision 266)', () => {
    for (const time of ['12:30', '1:0', '12:30:00', '-1:30', '1_0:30', '1:30.5', '09:30']) {
      const written = `---\nt: ${yamlScalar(time)}\n---\n`
      expect(matter(written).data.t).toBe(time)
    }
    expect(yamlScalar('12:30')).toBe("'12:30'")
    expect(yamlScalar('12:30 pm')).toBe('12:30 pm')
    expect(yamlScalar('1.5:30')).toBe('1.5:30')
  })
})

describe('propertyScalar (decision 177)', () => {
  it('quotes a typed value where YAML would misread it, trimmed', () => {
    expect(propertyScalar('text', ' Note: see x ')).toBe("'Note: see x'")
    expect(propertyScalar('select', 'in progress')).toBe('in progress')
    expect(propertyScalar('relation', '[[Plan]]')).toBe("'[[Plan]]'")
  })

  it('leaves a number bare, so it stays a number', () => {
    expect(propertyScalar('number', ' 42 ')).toBe('42')
  })

  it('leaves a checkbox bare, so it stays true or false (decision 191)', () => {
    expect(propertyScalar('checkbox', 'true')).toBe('true')
    expect(propertyScalar('checkbox', 'false')).toBe('false')
  })

  it('writes nothing for a value cleared', () => {
    expect(propertyScalar('text', '   ')).toBe('')
    expect(propertyScalar('number', '')).toBe('')
  })
})

describe('readFrontmatterKey', () => {
  it('reads a key, unquoted', () => {
    expect(readFrontmatterKey(NOTE, 'status')).toBe('draft')
    expect(readFrontmatterKey("---\na: 'x: y'\nb: \"q\"\n---\n", 'a')).toBe('x: y')
    expect(readFrontmatterKey("---\na: 'it''s'\nb: \"q\"\n---\n", 'b')).toBe('q')
    expect(readFrontmatterKey("---\na: 'it''s'\n---\n", 'a')).toBe("it's")
  })

  it('gives null for a key not there, an empty one, or a note with no frontmatter', () => {
    expect(readFrontmatterKey(NOTE, 'missing')).toBeNull()
    expect(readFrontmatterKey('---\nstatus:\n---\n', 'status')).toBeNull()
    expect(readFrontmatterKey('# No block\n', 'status')).toBeNull()
  })

  it('leaves a lone quote as it is', () => {
    expect(readFrontmatterKey("---\na: '\n---\n", 'a')).toBe("'")
  })
})

describe('setFrontmatterKey', () => {
  it('replaces a key in place, leaving the rest byte for byte', () => {
    expect(setFrontmatterKey(NOTE, 'status', 'done')).toBe(NOTE.replace('status: draft', 'status: done'))
  })

  it('adds a key at the end of the block', () => {
    expect(setFrontmatterKey('---\na: 1\n---\nBody\n', 'b', '2')).toBe('---\na: 1\nb: 2\n---\nBody\n')
  })

  it('makes a block for a note with none', () => {
    expect(setFrontmatterKey('# Title\n', 'status', 'draft')).toBe('---\nstatus: draft\n---\n\n# Title\n')
  })

  it('writes a key with no value as the key alone (decision 177)', () => {
    expect(setFrontmatterKey('---\nstatus: draft\n---\n', 'status', '')).toBe('---\nstatus:\n---\n')
    expect(setFrontmatterKey('# Title\n', 'status', '')).toBe('---\nstatus:\n---\n\n# Title\n')
  })

  it('removes a key, and the block once it is empty', () => {
    expect(setFrontmatterKey('---\na: 1\nb: 2\n---\n', 'a', null)).toBe('---\nb: 2\n---\n')
    expect(setFrontmatterKey('---\na: 1\n---\n\nBody\n', 'a', null)).toBe('Body\n')
  })

  it('removes the items of a list with its key, so none are left under the key above (decision 177)', () => {
    const removed = setFrontmatterKey(NOTE, 'people', null)
    expect(removed).toBe('---\nstatus: draft\nsource: web\n---\n\n# Body\n')
    expect(matter(removed).data).toEqual({ status: 'draft', source: 'web' })
  })

  it('replaces a list written as items with one line', () => {
    expect(setFrontmatterKey(NOTE, 'people', '[ann]')).toBe('---\nstatus: draft\npeople: [ann]\nsource: web\n---\n\n# Body\n')
  })

  it('takes in items written at the key’s own indent, as YAML allows', () => {
    expect(setFrontmatterKey('---\nlist:\n- a\n- b\nnext: 1\n---\n', 'list', null)).toBe('---\nnext: 1\n---\n')
  })

  it('does nothing removing a key that is not there', () => {
    expect(setFrontmatterKey(NOTE, 'missing', null)).toBe(NOTE)
    expect(setFrontmatterKey('# Title\n', 'missing', null)).toBe('# Title\n')
  })
})

describe('readFrontmatterList', () => {
  it('reads a list in either shape', () => {
    expect(readFrontmatterList(NOTE, 'people')).toEqual(['ann', 'bob'])
    expect(readFrontmatterList('---\npeople: [ann, "bob"]\n---\n', 'people')).toEqual(['ann', 'bob'])
  })

  it('unquotes each item as it was written (decision 177)', () => {
    expect(readFrontmatterList("---\na: ['#it''s', \"b\"]\n---\n", 'a')).toEqual(["#it's", 'b'])
    expect(readFrontmatterList("---\na:\n  - '#x'\n---\n", 'a')).toEqual(['#x'])
  })

  it('reads an empty list, a missing key and a note with no block as no items', () => {
    expect(readFrontmatterList('---\npeople: []\n---\n', 'people')).toEqual([])
    expect(readFrontmatterList(NOTE, 'missing')).toEqual([])
    expect(readFrontmatterList('# Title\n', 'people')).toEqual([])
  })
})

describe('setProperty, a value typed in a view (decisions 191 and 192)', () => {
  const NOTE = '---\ntopics: [alpha, beta]\nsource: plain\n---\n\nBody.\n'
  const read = (raw: string): Record<string, unknown> => matter(raw, { cache: false } as never).data

  it('writes a list from the text between its commas', () => {
    expect(read(setProperty(NOTE, 'topics', 'alpha, beta, gamma', 'multi')).topics).toEqual(['alpha', 'beta', 'gamma'])
    expect(read(setProperty(NOTE, 'topics', ' one ,, two: x ', 'multi')).topics).toEqual(['one', 'two: x'])
  })

  it('writes any other value as the YAML that reads back as it', () => {
    expect(read(setProperty(NOTE, 'source', 'Talk: part 2 #3', 'text')).source).toBe('Talk: part 2 #3')
    expect(read(setProperty(NOTE, 'count', '42', 'number')).count).toBe(42)
    expect(read(setProperty(NOTE, 'done', 'true', 'checkbox')).done).toBe(true)
  })

  it('removes the key for no value', () => {
    expect(read(setProperty(NOTE, 'topics', null, 'multi'))).toEqual({ source: 'plain' })
  })
})

describe('setFrontmatterList (decision 177)', () => {
  it('writes the list on its key’s line, in place', () => {
    expect(setFrontmatterList(NOTE, 'people', ['ann', 'bob', 'cy'])).toBe(
      '---\nstatus: draft\npeople: [ann, bob, cy]\nsource: web\n---\n\n# Body\n'
    )
  })

  it('drops empty items, and keeps an emptied list as an empty one rather than removing it', () => {
    expect(setFrontmatterList('---\npeople: [ann]\n---\n', 'people', [' ', ''])).toBe('---\npeople: []\n---\n')
    expect(setFrontmatterList('---\npeople: [ann]\n---\n', 'people', ['ann', ' bob ', ''])).toBe('---\npeople: [ann, bob]\n---\n')
  })

  it('quotes an item YAML would misread inside a list', () => {
    expect(setFrontmatterList('---\na: []\n---\n', 'a', ['#x', 'b]', '7'])).toBe("---\na: ['#x', 'b]', '7']\n---\n")
  })
})

describe('a list written into new frontmatter (decision 344)', () => {
  it('quotes each item YAML would misread, and leaves the rest bare', () => {
    expect(flowList(['R&D', '#urgent', 'null', '007', '[draft]', 'work'])).toBe(
      "[R&D, '#urgent', 'null', '007', '[draft]', work]"
    )
  })

  it('quotes a date, and the numbers YAML spells with a dot or a sign, as it reads them as a date and numbers', () => {
    expect(flowList(['2026-01-05', '2026-1-5 10:00:00', '.inf', '-.Inf', '.NaN', '-0x1f', '.5_0'])).toBe(
      "['2026-01-05', '2026-1-5 10:00:00', '.inf', '-.Inf', '.NaN', '-0x1f', '.5_0']"
    )
    expect(yamlScalar('.inf')).toBe("'.inf'")
  })

  it('leaves out empty items', () => {
    expect(flowList([' a ', '', '  '])).toBe('[a]')
  })
})

describe('a list written into new frontmatter, for any items (decision 344)', () => {
  it('reads back as written', () => {
    const item = fc
      .string({ minLength: 1, maxLength: 12 })
      .filter((text) => text === text.trim() && !text.includes(','))
    fc.assert(
      fc.property(fc.array(item, { maxLength: 5 }), (items) => {
        expect(matter(`---\ntags: ${flowList(items)}\n---\n`, {}).data.tags).toEqual(items)
      })
    )
  })
})

describe('listFrontmatterKeys', () => {
  it('lists the keys in file order, not the items of a list', () => {
    expect(listFrontmatterKeys(NOTE)).toEqual(['status', 'people', 'source'])
    expect(listFrontmatterKeys('# Title\n')).toEqual([])
  })
})

describe('isListValue', () => {
  it('knows a list in either shape', () => {
    expect(isListValue(NOTE, 'people')).toBe(true)
    expect(isListValue('---\npeople: []\n---\n', 'people')).toBe(true)
  })

  it('knows a scalar, an empty key at the end, a missing key and a note with no block are not lists', () => {
    expect(isListValue(NOTE, 'status')).toBe(false)
    expect(isListValue('---\nstatus:\n---\n', 'status')).toBe(false)
    expect(isListValue(NOTE, 'missing')).toBe(false)
    expect(isListValue('# Title\n', 'people')).toBe(false)
  })
})

describe('frontmatter written by the panel, for any typed value', () => {
  const typed = fc.string({ maxLength: 20 }).filter((text) => !/[\r\n]/.test(text))

  it('reads back as what was typed, trimmed, and the indexer reads the same', () => {
    fc.assert(
      fc.property(typed, (text) => {
        const written = setFrontmatterKey(NOTE, 'status', propertyScalar('text', text))
        expect(readFrontmatterKey(written, 'status') ?? '').toBe(text.trim())
        const parsed = matter(written).data
        expect(parsed.source).toBe('web')
        if (text.trim()) expect(String(parsed.status)).toBe(text.trim())
      })
    )
  })
})

describe('a checkbox written in another case (decision 584)', () => {
  it('is ticked for true however the index reads it as true, `True` and `TRUE` too', () => {
    const ticked = ['true', 'True', 'TRUE'].map((value) => checkboxTicked(`---\ndone: ${value}\n---\n`, 'done'))
    expect(ticked).toEqual([true, true, true])
  })

  it('is not ticked for false, a word the index keeps as text, or no value', () => {
    expect(checkboxTicked('---\ndone: False\n---\n', 'done')).toBe(false)
    expect(checkboxTicked('---\ndone: yes\n---\n', 'done')).toBe(false)
    expect(checkboxTicked('---\ndone: tRue\n---\n', 'done')).toBe(false)
    expect(checkboxTicked('---\nother: true\n---\n', 'done')).toBe(false)
  })
})

describe('a checkbox, for any casing of true and false', () => {
  it('is ticked exactly when the index reads the value as true', () => {
    const cased = (base: string) =>
      fc
        .array(fc.boolean(), { minLength: base.length, maxLength: base.length })
        .map((upper) => [...base].map((char, at) => (upper[at] ? char.toUpperCase() : char)).join(''))
    const word = fc.constantFrom('true', 'false', 'yes', 'on').chain(cased)
    fc.assert(
      fc.property(word, (value) => {
        const note = `---\ndone: ${value}\n---\n`
        expect(checkboxTicked(note, 'done')).toBe(matter(note).data.done === true)
      })
    )
  })
})
