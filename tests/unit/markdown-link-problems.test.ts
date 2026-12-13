/**
 * Problems checks a markdown link as it checks a wikilink (PROGRESS.md decision 488). `[[Plan#Nope]]` was marked
 * and `[[Missing]]` listed as not written yet, while `[t](Plan.md#nope)` and `[t](Missing.md)` were not checked at
 * all. A markdown link is read as following it reads it: its path from the note's folder first, then by name, and
 * its heading by its words or its slug, escaped or not.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { noteProblems, problemLookup } from '../../src/shared/problems'
import { headingSlugs } from '../../src/shared/sections'

const note = (relPath: string, headings: string[], blocks: string[] = []) => ({
  relPath,
  title: relPath.replace(/^.*\//, '').replace(/\.md$/, ''),
  aliases: [],
  headings: headings.map((text) => ({ text })),
  blocks: blocks.map((id) => ({ id }))
})
const lookup = problemLookup(
  [
    note('Plan.md', ['Set up', 'Meeting with John'], ['goal']),
    note('Notes/Plan.md', ['Beside']),
    note('Notes/Trip.md', [])
  ],
  []
)
const marks = (content: string, notePath: string): [number, number, string][] =>
  noteProblems(content, lookup, null, notePath).map((problem) => [problem.from, problem.to, problem.code])
const messages = (content: string, notePath: string): string[] =>
  noteProblems(content, lookup, null, notePath).map((problem) => problem.message)

describe('a markdown link in Problems (decision 488)', () => {
  it('is marked when its note is not written yet, over the whole link', () => {
    expect(marks('See [t](Missing.md).', 'Index.md')).toEqual([[4, 19, 'missing-note']])
    expect(messages('[t](Missing.md)', 'Index.md')).toEqual([
      'No note named "Missing" yet. Following the link creates it.'
    ])
  })

  it('is marked at its fragment when the note has no such heading or block', () => {
    expect(marks('[t](Plan.md#nope) [u](Plan.md#^gone)', 'Index.md')).toEqual([
      [11, 16, 'missing-heading'],
      [29, 35, 'missing-block']
    ])
    expect(messages('[t](Plan.md#nope)', 'Index.md')).toEqual(['"Plan" has no heading "nope".'])
  })

  it('finds a heading by its words or its slug, escaped or not, and a block by its id', () => {
    const links = [
      '[a](Plan.md#Set%20up)',
      '[b](Plan.md#set-up)',
      '[c](<Plan.md#Meeting with John>)',
      '[d](Plan.md#meeting-with-john "Title")',
      '[e](Plan.md#^goal)'
    ]
    expect(marks(links.join(' '), 'Index.md')).toEqual([])
  })

  it('reads its path from the note’s folder first, then from the root, as following it does', () => {
    expect(marks('[t](Plan.md#Beside)', 'Notes/Trip.md')).toEqual([])
    expect(marks('[t](Plan.md#Set%20up)', 'Notes/Trip.md')).toEqual([[11, 20, 'missing-heading']])
    expect(marks('[t](../Plan.md#Set%20up) [u](/Plan.md#set-up)', 'Notes/Trip.md')).toEqual([])
  })

  it('checks a link to one of its own note’s headings against the note as it is', () => {
    expect(marks('# Top\n[t](#Bottom) [u](#top)', 'Notes/Trip.md')).toEqual([[4, 11, 'missing-heading']])
  })

  it('leaves a web address, a file, a link in code and a link in an aside alone', () => {
    const content = '[w](https://x.com/Gone.md) [f](pic.png) `[c](Gone.md)` %%[d](Gone.md)%% <!-- [e](Gone.md) -->'
    expect(marks(content, 'Index.md')).toEqual([])
  })
})

describe('a markdown link in Problems, for any heading (decision 488)', () => {
  const words = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ,.()'-]{0,20}$/).filter((text) => text.trim() === text)

  it('is not marked when it names the heading by its words, escaped, or by its slug', () => {
    fc.assert(
      fc.property(words, (heading) => {
        const vault = problemLookup([note('Plan.md', [heading])], [])
        // Brackets escaped too, as Stone writes a link, since a lone `)` ends one.
        const escaped = encodeURIComponent(heading).replace(/\(/g, '%28').replace(/\)/g, '%29')
        const links = `[a](Plan.md#${escaped}) [b](Plan.md#${headingSlugs([heading])[0]})`
        expect(noteProblems(links, vault, null, 'Index.md')).toEqual([])
      })
    )
  })
})
