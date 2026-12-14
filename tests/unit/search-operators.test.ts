/**
 * The vault search's operators, each of them, and names and words in either Unicode form (third audit, files-search
 * 4, 5 and 6). Only the first `tag:`, `path:` and `file:` were operators, so `tag:proj tag:home` looked for the words
 * "tag:home" and listed notes without the tag; `-path:Notes` was read as a word to leave out, which no note holds, so
 * it left out nothing; and `file:Señor` and `niño`, typed in one form, missed a note named and written in the other.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { extractOperators, inSearchScope, searchPattern } from '../../src/main/vault/search-pattern'
import type { NoteMeta } from '../../src/shared/types'

const note = (relPath: string, tags: string[] = []): NoteMeta => ({ relPath, tags }) as unknown as NoteMeta
const nfd = (text: string): string => text.normalize('NFD')
const inScope = (relPath: string, query: string, tags: string[] = []): boolean =>
  inSearchScope(note(relPath, tags), extractOperators(query))

describe('every operator of a query (third audit, files-search 5)', () => {
  it('narrows by each tag:, so a note must hold them all', () => {
    expect(extractOperators('tag:proj tag:home plan').text).toBe('plan')
    expect(inScope('Plan.md', 'tag:proj tag:home', ['proj'])).toBe(false)
    expect(inScope('Plan.md', 'tag:proj tag:home', ['proj', 'home'])).toBe(true)
  })

  it('narrows by each path: and file: the same way', () => {
    expect(inScope('Notes/home/Tea.md', 'path:Notes path:home')).toBe(true)
    expect(inScope('Notes/work/Tea.md', 'path:Notes path:home')).toBe(false)
    expect(inScope('Notes/Green tea.md', 'file:green file:tea')).toBe(true)
    expect(inScope('Notes/Green.md', 'file:green file:tea')).toBe(false)
  })
})

describe('an operator with a dash before it (third audit, files-search 6)', () => {
  it('leaves out the notes it names, and is not a word to leave out', () => {
    const scope = extractOperators('tea -path:Notes')
    expect(scope.text).toBe('tea')
    expect(scope.without).toEqual([])
    expect(inScope('Notes/home.md', 'tea -path:Notes')).toBe(false)
    expect(inScope('Projects/Tea.md', 'tea -path:Notes')).toBe(true)
  })

  it('leaves out a tag with the tags nested under it, and a name', () => {
    expect(inScope('Plan.md', 'intro -tag:proj', ['proj/alpha'])).toBe(false)
    expect(inScope('Plan.md', 'intro -tag:#proj', ['home'])).toBe(true)
    expect(inScope('Notes/Plan.md', '-file:plan')).toBe(false)
    expect(inScope('Notes/Road.md', '-file:plan')).toBe(true)
  })

  it('is taken in a regular expression search too, as an operator without a dash is', () => {
    const scope = extractOperators('^- \\[ \\] -path:Archive', true)
    expect(scope.text).toBe('^- \\[ \\]')
    expect(inSearchScope(note('Archive/Old.md'), scope)).toBe(false)
  })
})

describe('a name or a word in the other Unicode form (third audit, files-search 4)', () => {
  it('is found by file:, path: and tag: typed in either form', () => {
    expect(inScope(nfd('Notes/Señor.md'), 'file:Señor')).toBe(true)
    expect(inScope('Notes/Señor.md', nfd('file:Señor'))).toBe(true)
    expect(inScope(nfd('Años/Plan.md'), 'path:años')).toBe(true)
    expect(inScope('Plan.md', 'tag:café', [nfd('café')])).toBe(true)
    expect(inScope(nfd('Notes/Señor.md'), '-file:señor')).toBe(false)
  })

  it('is found in a note’s text, at its place there, typed in either form', () => {
    const found = searchPattern('niño', {}, true)!.exec(nfd('El niño juega'))
    expect([found?.index, found?.[0]]).toEqual([3, nfd('niño')])
    expect(searchPattern(nfd('niño'), {})!.test('El niño juega')).toBe(true)
  })

  it('keeps a search by case and by whole word', () => {
    expect(searchPattern('Niño', { caseSensitive: true, wholeWord: true })!.test(nfd('Un Niño'))).toBe(true)
    expect(searchPattern('Niño', { caseSensitive: true })!.test(nfd('un niño'))).toBe(false)
    expect(searchPattern('niño', { wholeWord: true })!.test(nfd('niños'))).toBe(false)
  })

  it('is left as typed in a regular expression', () => {
    expect(searchPattern('ni.o', { regex: true })!.test('niño')).toBe(true)
    expect(searchPattern('niño', { regex: true })!.test(nfd('niño'))).toBe(false)
  })
})

describe('a word in either Unicode form, for any text', () => {
  const letter = fc.constantFrom('a', 'e', 'n', 'ñ', 'é', 'ü', 'Å', 'ő', 'ç', '.', '(', ' ', 'ǖ')

  it('finds the text written in either form, the whole of it', () => {
    fc.assert(
      fc.property(fc.array(letter, { minLength: 1, maxLength: 8 }).map((chars) => chars.join('')), (typed) => {
        for (const written of [typed.normalize('NFC'), typed.normalize('NFD')]) {
          for (const query of [typed.normalize('NFC'), typed.normalize('NFD')]) {
            expect(searchPattern(query, { caseSensitive: true })!.exec(written)?.[0]).toBe(written)
          }
        }
      })
    )
  })
})
