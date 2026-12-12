import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { buildLinkIndex, resolveName, type Nameable } from '../../src/shared/link-index'
import { linkNameFor } from '../../src/shared/link-name'

const note = (relPath: string, title: string, aliases: string[] = []): Nameable => ({ relPath, title, aliases })

describe('the name a link to a note is written with', () => {
  it('is the heading when no other note answers to it', () => {
    const plan = note('Plan.md', 'Launch plan')
    expect(linkNameFor(plan, [plan, note('Other.md', 'Other')])).toBe('Launch plan')
  })

  it('is the file name when another note has the same heading', () => {
    const monday = note('Standup 1.md', 'Meeting notes')
    const tuesday = note('Standup 2.md', 'Meeting notes')
    expect(linkNameFor(monday, [monday, tuesday])).toBe('Standup 1')
    expect(linkNameFor(tuesday, [monday, tuesday])).toBe('Standup 2')
  })

  it('is the file name when the heading is another note’s alias', () => {
    const roadmap = note('Q3.md', 'Roadmap')
    expect(linkNameFor(roadmap, [roadmap, note('Plans.md', 'Plans', ['roadmap'])])).toBe('Q3')
  })

  it('is the file name when the heading is another note’s path', () => {
    const copy = note('Copy.md', 'Plans/Roadmap')
    expect(linkNameFor(copy, [copy, note('Plans/Roadmap.md', 'Roadmap')])).toBe('Copy')
  })

  it('keeps the heading when only the note itself also answers to it', () => {
    const roadmap = note('Q3.md', 'Roadmap', ['Roadmap'])
    expect(linkNameFor(roadmap, [roadmap])).toBe('Roadmap')
  })

  it('is the path when a note in another folder has the same file name', () => {
    const plans = note('Plans/Review.md', 'Weekly')
    const archive = note('Archive/Review.md', 'Weekly')
    expect(linkNameFor(plans, [plans, archive])).toBe('Plans/Review')
    expect(linkNameFor(archive, [plans, archive])).toBe('Archive/Review')
  })

  it('is the path when another note’s heading is the file name', () => {
    const twin = note('Notes/Twin.md', 'Twin')
    expect(linkNameFor(twin, [twin, note('Shadow.md', 'Twin')])).toBe('Notes/Twin')
  })

  it('is the path when another note’s path is the file name', () => {
    const nested = note('Plans/Review.md', 'Review')
    const top = note('Review.md', 'Top review')
    expect(linkNameFor(nested, [nested, top])).toBe('Plans/Review')
  })

  it('is a daily note’s file name, not the date as the tree shows it', () => {
    const day = note('Journal/2026-12-11.md', '2026-12-11')
    expect(linkNameFor(day, [day])).toBe('2026-12-11')
  })

  it('passes over a heading that a link cannot hold', () => {
    for (const title of ['C# basics', 'Plan | draft', 'See ^ref', '[x] done', 'Odd ]] end']) {
      const odd = note('Odd.md', title)
      expect(linkNameFor(odd, [odd])).toBe('Odd')
    }
  })

  it('trims a heading’s outer spaces and keeps its case', () => {
    const plan = note('Plan.md', '  Launch Plan ')
    expect(linkNameFor(plan, [plan])).toBe('Launch Plan')
  })
})

describe('the name a link to a note is written with, for any vault read in any order', () => {
  const names = ['Alpha', 'alpha', 'Beta', 'Plans/Alpha', 'Gamma']
  const vaultNotes = fc.uniqueArray(
    fc.record({
      folder: fc.constantFrom('', 'Plans/', 'Archive/', 'Alpha/'),
      name: fc.constantFrom('Alpha', 'Beta', 'Gamma', 'Review'),
      title: fc.constantFrom(...names),
      aliases: fc.array(fc.constantFrom(...names), { maxLength: 2 })
    }),
    { minLength: 1, maxLength: 7, selector: (n) => `${n.folder}${n.name}`.toLowerCase() }
  )
  const vaults = vaultNotes
    .map((list) => list.map((n) => note(`${n.folder}${n.name}.md`, n.title, n.aliases)))
    .chain((notes) => fc.tuple(fc.constant(notes), fc.shuffledSubarray(notes, { minLength: notes.length, maxLength: notes.length })))

  it('reaches that note, whichever order the vault reads the notes in', () => {
    fc.assert(
      fc.property(vaults, ([notes, readOrder]) => {
        const index = buildLinkIndex(readOrder)
        for (const one of notes) expect(resolveName(index, linkNameFor(one, notes))).toBe(one.relPath)
      })
    )
  })
})
