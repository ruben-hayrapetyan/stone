/**
 * `#Home` and `#home` are one tag, as in Obsidian (PROGRESS.md decision 489). Search's `tag:home` found both, but the
 * tag list counted them apart (`home · 1`, `Home · 1`) and renaming `home` left `#Home` as it was. They are now
 * counted together, listed once under the spelling most notes use, and renamed together.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { countTags, isWithinTag, renameTagIn } from '../../src/shared/note-tags'

describe('tags that differ only in case (decision 489)', () => {
  it('are counted as one, under the spelling most notes use', () => {
    expect(countTags([['Home'], ['home'], ['home', 'HOME'], ['work']])).toEqual([
      { tag: 'home', count: 3 },
      { tag: 'work', count: 1 }
    ])
  })

  it('take the spelling that sorts first when as many notes use each, nested ones too', () => {
    expect(countTags([['Proj/Alpha'], ['proj/alpha']])).toEqual([
      { tag: 'Proj', count: 2 },
      { tag: 'Proj/Alpha', count: 2 }
    ])
  })

  it('hold the tags nested under them in any case', () => {
    expect(['Proj', 'proj/Alpha', 'PROJ/alpha/one', 'Project'].map((tag) => isWithinTag(tag, 'proj'))).toEqual([
      true,
      true,
      true,
      false
    ])
  })

  it('are renamed together, in the text and in the frontmatter, with the tags nested under them', () => {
    const note = [
      '---',
      'tags: [Home, work]',
      'also:',
      '  - x',
      '---',
      '#Home and #home and #HOME/kitchen, not #homework'
    ].join('\n')
    const renamed = ['---', 'tags: [house, work]', 'also:', '  - x', '---']
    renamed.push('#house and #house and #house/kitchen, not #homework')
    expect(renameTagIn(note, 'home', 'house')).toBe(renamed.join('\n'))
    expect(renameTagIn('---\ntags:\n  - Home\n---\n', 'HOME', 'house')).toBe('---\ntags:\n  - house\n---\n')
    expect(renameTagIn('---\ntags: Home work\n---\n', 'home', 'house')).toBe('---\ntags: house work\n---\n')
  })

  it('can be brought to one spelling by a rename', () => {
    expect(renameTagIn('#home #Home #HOME', 'home', 'Home')).toBe('#Home #Home #Home')
  })
})

describe('tags that differ only in case, for any tag (decision 489)', () => {
  const tag = fc.stringMatching(/^[A-Za-z][A-Za-z_-]{0,8}$/)
  const anyCase = (text: string, flips: boolean[]): string => {
    const upper = (at: number): boolean => flips[at % (flips.length || 1)] ?? false
    return [...text].map((letter, at) => (upper(at) ? letter.toUpperCase() : letter.toLowerCase())).join('')
  }
  const cases = fc.array(fc.array(fc.boolean(), { maxLength: 9 }), { minLength: 1, maxLength: 4 })

  it('are counted as one and renamed together', () => {
    fc.assert(
      fc.property(tag, cases, (name, flipsEach) => {
        const spellings = flipsEach.map((flips) => anyCase(name, flips))
        expect(countTags(spellings.map((spelling) => [spelling]))).toEqual([
          { tag: expect.toSatisfy((shown: string) => spellings.includes(shown)), count: spellings.length }
        ])
        const text = spellings.map((spelling) => `#${spelling}`).join(' ')
        expect(renameTagIn(text, name, 'renamed')).toBe(spellings.map(() => '#renamed').join(' '))
      })
    )
  })
})
