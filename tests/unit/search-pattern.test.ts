import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { NoteMeta } from '../../src/shared/types'
import { extractOperators, inSearchScope, patternProblem, searchPattern } from '../../src/main/vault/search-pattern'
import { countTags } from '../../src/shared/note-tags'

/** Every text the pattern finds in `text`. */
function found(text: string, query: string, options: Parameters<typeof searchPattern>[1] = {}): string[] {
  const pattern = searchPattern(query, options, true)
  return pattern ? [...text.matchAll(pattern)].map((match) => match[0]) : []
}

describe('searchPattern', () => {
  it('has no pattern for no text, nor for a regular expression that is not finished', () => {
    expect(searchPattern('', {})).toBeNull()
    expect(searchPattern('(', { regex: true })).toBeNull()
    expect(searchPattern('(', { regex: true, wholeWord: true })).toBeNull()
  })

  it('finds plain text as written, its signs and all, in any case unless asked', () => {
    expect(found('Cost (a.k.a. price) is $5', '(a.k.a.')).toEqual(['(a.k.a.'])
    expect(found('Plan, plan', 'plan')).toEqual(['Plan', 'plan'])
    expect(found('Plan, plan', 'plan', { caseSensitive: true })).toEqual(['plan'])
  })

  it('reads a regular expression’s ^ and $ as a line’s start and end (decision 272)', () => {
    expect(found('- one\n- two\nnot - three', '^- \\w+', { regex: true })).toEqual(['- one', '- two'])
    expect(found('one done\ntwo done\n', 'done$', { regex: true })).toEqual(['done', 'done'])
  })

  it('is global only when asked', () => {
    expect(searchPattern('a', {})?.global).toBe(false)
    expect(searchPattern('a', {}, true)?.global).toBe(true)
  })
})

describe('a whole-word searchPattern (decision 274)', () => {
  it('finds a word in any alphabet, and not inside a longer one', () => {
    expect(found('A café, the cafés', 'café', { wholeWord: true })).toEqual(['café'])
    expect(found('A café', 'caf', { wholeWord: true })).toEqual([])
    expect(found('Բարև, Բարևներ', 'Բարև', { wholeWord: true })).toEqual(['Բարև'])
    expect(found('Привет! приветствую', 'привет', { wholeWord: true })).toEqual(['Привет'])
    expect(found('über Über', 'über', { wholeWord: true, caseSensitive: true })).toEqual(['über'])
  })

  it('takes a combining mark, a digit or an underscore as part of a word', () => {
    expect(found('café cafe', 'cafe', { wholeWord: true })).toEqual(['cafe'])
    expect(found('plan2 plan_b plan', 'plan', { wholeWord: true })).toEqual(['plan'])
  })

  it('holds each alternative of a regular expression to a word’s edges', () => {
    expect(found('cat, hotdog, dog', 'cat|dog', { wholeWord: true, regex: true })).toEqual(['cat', 'dog'])
  })

  it('reads a regular expression written for the old reading, such as one with \\-, as it did', () => {
    expect(found('a well-known fact', 'well\\-known', { wholeWord: true, regex: true })).toEqual(['well-known'])
  })
})

describe('extractOperators (decision 275)', () => {
  it('leaves a query with none as typed, spaces and all', () => {
    expect(extractOperators('^    - ')).toEqual({ text: '^    - ', filters: [], without: [] })
  })

  it('takes out a path, a file and a tag, in lower case, a quoted one with its spaces', () => {
    expect(extractOperators('path:"My Projects" plan file:Road tag:#Work')).toEqual({
      text: 'plan',
      filters: [
        { kind: 'path', value: 'my projects', negated: false },
        { kind: 'file', value: 'road', negated: false },
        { kind: 'tag', value: 'work', negated: false }
      ],
      without: []
    })
  })

  it('takes the spaces around an operator with it, keeping one between the parts it stood between', () => {
    expect(extractOperators('path:list ^    - ').text).toBe('^    - ')
    expect(extractOperators('  path:list  plan').text).toBe('plan')
    expect(extractOperators('ship path:x  it').text).toBe('ship it')
    expect(extractOperators('ship  it path:x').text).toBe('ship  it')
  })

  it('leaves a word with a colon inside it to the text', () => {
    expect(extractOperators('xpath:a')).toEqual({ text: 'xpath:a', filters: [], without: [] })
  })
})

describe('inSearchScope', () => {
  const note = { relPath: 'Projects/Road Map.md', tags: ['Work'] } as NoteMeta
  const scope = (query: string): ReturnType<typeof extractOperators> => extractOperators(query)

  it('holds a note inside every filter the query gives', () => {
    expect(inSearchScope(note, scope('plan'))).toBe(true)
    expect(inSearchScope(note, scope('path:projects file:road tag:work'))).toBe(true)
  })

  it('leaves out a note outside its path, its file name or its tag', () => {
    expect(inSearchScope(note, scope('path:archive'))).toBe(false)
    expect(inSearchScope(note, scope('file:projects'))).toBe(false)
    expect(inSearchScope(note, scope('tag:home'))).toBe(false)
  })
})

const tagged = (tags: string[]): NoteMeta => ({ relPath: 'a.md', tags }) as NoteMeta

describe('a tag: search takes in the tags nested under it (decision 366)', () => {
  it('holds a note tagged under the tag, in any case, and not one whose tag only begins with it', () => {
    expect(inSearchScope(tagged(['Proj/Alpha']), extractOperators('tag:proj'))).toBe(true)
    expect(inSearchScope(tagged(['project']), extractOperators('tag:proj'))).toBe(false)
    expect(inSearchScope(tagged(['proj']), extractOperators('tag:proj/alpha'))).toBe(false)
  })
})

describe('a tag: search, for any notes and their nested tags (decision 366)', () => {
  const tag = fc.array(fc.constantFrom('a', 'b', 'c'), { minLength: 1, maxLength: 3 }).map((parts) => parts.join('/'))
  const notes = fc.array(fc.array(tag, { maxLength: 3 }), { maxLength: 6 })

  it('holds as many notes as the tag is counted for', () => {
    fc.assert(
      fc.property(notes, (tagLists) => {
        for (const { tag: counted, count } of countTags(tagLists)) {
          const held = tagLists.filter((tags) => inSearchScope(tagged(tags), extractOperators(`tag:${counted}`)))
          expect(held.length).toBe(count)
        }
      })
    )
  })
})

describe('a whole-word searchPattern, for any word', () => {
  const letters = fc.constantFrom(...'abzéüßжщբևաαω中'.split(''))
  const word = fc.array(letters, { minLength: 1, maxLength: 6 }).map((chars) => chars.join(''))
  const edge = fc.constantFrom(' ', ',', '.', '(', '"', '\n', '')

  it('finds the word between anything but letters, and not with a letter on either side', () => {
    fc.assert(
      fc.property(word, edge, edge, letters, (query, before, after, letter) => {
        expect(found(`${before}${query}${after}`, query, { wholeWord: true, caseSensitive: true })).toEqual([query])
        expect(found(`${query}${letter}`, query, { wholeWord: true, caseSensitive: true })).toEqual([])
        expect(found(`${letter}${query}`, query, { wholeWord: true, caseSensitive: true })).toEqual([])
      })
    )
  })
})

describe('a regular expression that does not compile (decision 589)', () => {
  const regex = { caseSensitive: false, wholeWord: false, regex: true }

  it('says why, as the pattern is read once the operators are taken out', () => {
    expect(patternProblem('talo(', regex)).toBe('Not a valid regular expression: Unterminated group.')
    expect(patternProblem('path:Notes [a-', regex)).toBe('Not a valid regular expression: Unterminated character class.')
  })

  it('says nothing for a pattern that compiles, an empty one, or a search that is not a regular expression', () => {
    expect(patternProblem('tal(o)', regex)).toBeNull()
    expect(patternProblem('path:Notes', regex)).toBeNull()
    expect(patternProblem('', regex)).toBeNull()
    expect(patternProblem('talo(', { ...regex, regex: false })).toBeNull()
  })
})
