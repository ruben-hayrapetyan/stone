import fc from 'fast-check'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as shared from '../../src/shared/problems'
import { ProblemsCache, type CheckedNote } from '../../src/main/vault/problems-cache'

/**
 * The Problems panel's list, found again after every save. It read every note's text each time, 280 ms of the main
 * process in 5,000 notes (PROGRESS.md decision 657, the fourth audit's long-sessions 7). Each note's problems are now
 * kept until its text changes, or until what links are checked against does.
 */

vi.mock('../../src/shared/problems', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../src/shared/problems')>()
  return { ...real, noteProblems: vi.fn(real.noteProblems) }
})

const checked = vi.mocked(shared.noteProblems)
const checkedPaths = (): string[] => checked.mock.calls.map((call) => call[3] as string)

/** A note as the index lists it after a read: a new object each time, though nothing in it changed. */
function note(relPath: string, parts: Partial<CheckedNote> = {}): CheckedNote {
  return { relPath, title: relPath.replace(/\.md$/, ''), aliases: [], headings: [], blocks: [], ...parts }
}

/** The index's notes and texts, which the tests change as saves would. */
function vaultOf(texts: Record<string, string>): { notes: Map<string, CheckedNote>; contents: Map<string, string> } {
  return {
    notes: new Map(Object.keys(texts).map((relPath) => [relPath, note(relPath)])),
    contents: new Map(Object.entries(texts))
  }
}

const listedIn = (cache: ProblemsCache, vault: ReturnType<typeof vaultOf>, views: string[] = []): string[] =>
  cache.problems(vault.notes, vault.contents, views).map((found) => found.relPath)

beforeEach(() => {
  checked.mockClear()
})

describe('ProblemsCache (decision 657)', () => {
  it('lists the notes with problems, in order of path', () => {
    const vault = vaultOf({ 'B.md': 'See [[Nowhere]]', 'A.md': 'See [[B#Missing]]', 'C.md': 'Fine, see [[A]]' })
    expect(listedIn(new ProblemsCache(), vault)).toEqual(['A.md', 'B.md'])
  })

  it('checks again only the note whose text changed', () => {
    const vault = vaultOf({ 'A.md': 'See [[B]]', 'B.md': 'See [[Nowhere]]', 'C.md': 'Plain' })
    const cache = new ProblemsCache()
    expect(listedIn(cache, vault)).toEqual(['B.md'])
    checked.mockClear()
    vault.contents.set('B.md', 'See [[A]]')
    vault.notes.set('B.md', note('B.md'))
    expect(listedIn(cache, vault)).toEqual([])
    expect(checkedPaths()).toEqual(['B.md'])
  })

  it('checks no note again when nothing changed', () => {
    const vault = vaultOf({ 'A.md': 'See [[Nowhere]]' })
    const cache = new ProblemsCache()
    listedIn(cache, vault)
    checked.mockClear()
    expect(listedIn(cache, vault)).toEqual(['A.md'])
    expect(checked).not.toHaveBeenCalled()
  })

  it('checks again, when a heading is added, the notes that link to its note and no other', () => {
    const vault = vaultOf({ 'A.md': 'See [[B#Part]]', 'B.md': 'Text', 'C.md': 'See [[Nowhere]]' })
    const cache = new ProblemsCache()
    expect(listedIn(cache, vault)).toEqual(['A.md', 'C.md'])
    checked.mockClear()
    vault.contents.set('B.md', '# Part\n')
    vault.notes.set('B.md', note('B.md', { headings: [{ text: 'Part' }] }))
    expect(listedIn(cache, vault)).toEqual(['C.md'])
    expect(checkedPaths().sort()).toEqual(['A.md', 'B.md'])
  })

  it('leaves a note with a plain link as it was when a heading of the note it links to changes', () => {
    const vault = vaultOf({ 'A.md': 'See [[B]]', 'B.md': 'Text' })
    const cache = new ProblemsCache()
    listedIn(cache, vault)
    checked.mockClear()
    vault.contents.set('B.md', '# New\n')
    vault.notes.set('B.md', note('B.md', { headings: [{ text: 'New' }] }))
    expect(listedIn(cache, vault)).toEqual([])
    expect(checkedPaths()).toEqual(['B.md'])
  })

  it('checks again a note that links to a heading of a note now gone', () => {
    const vault = vaultOf({ 'A.md': 'See [[B#Part]]', 'B.md': '# Part\n' })
    vault.notes.set('B.md', note('B.md', { headings: [{ text: 'Part' }] }))
    const cache = new ProblemsCache()
    expect(listedIn(cache, vault)).toEqual([])
    vault.notes.delete('B.md')
    vault.contents.delete('B.md')
    checked.mockClear()
    expect(listedIn(cache, vault)).toEqual(['A.md'])
    expect(checkedPaths()).toEqual(['A.md'])
  })

  it('checks again the notes that link to a note whose block id or alias changes', () => {
    const vault = vaultOf({ 'A.md': 'See [[B#^quote]] and [[Bee]]', 'B.md': 'Text', 'C.md': 'Plain' })
    const cache = new ProblemsCache()
    expect(listedIn(cache, vault)).toEqual(['A.md'])
    vault.notes.set('B.md', note('B.md', { blocks: [{ id: 'quote' }] }))
    checked.mockClear()
    expect(listedIn(cache, vault)).toEqual(['A.md'])
    expect(checkedPaths()).toEqual(['A.md'])
    vault.notes.set('B.md', note('B.md', { blocks: [{ id: 'quote' }], aliases: ['Bee'] }))
    expect(listedIn(cache, vault)).toEqual([])
  })

  it('checks every note again when a note is added, gone or renamed, and lists no note that is gone', () => {
    const vault = vaultOf({ 'A.md': 'See [[Later]]', 'B.md': 'See [[Nowhere]]' })
    const cache = new ProblemsCache()
    expect(listedIn(cache, vault)).toEqual(['A.md', 'B.md'])
    vault.notes.set('Later.md', note('Later.md'))
    vault.contents.set('Later.md', 'New')
    expect(listedIn(cache, vault)).toEqual(['B.md'])
    vault.notes.delete('B.md')
    vault.contents.delete('B.md')
    expect(listedIn(cache, vault)).toEqual([])
    vault.notes.delete('Later.md')
    vault.notes.set('Renamed.md', note('Renamed.md'))
    vault.contents.delete('Later.md')
    vault.contents.set('Renamed.md', 'New')
    expect(listedIn(cache, vault)).toEqual(['A.md'])
  })

  it('checks every note again when a note is retitled under the same path', () => {
    const vault = vaultOf({ 'A.md': 'See [[Called]]', 'B.md': 'Text' })
    const cache = new ProblemsCache()
    expect(listedIn(cache, vault)).toEqual(['A.md'])
    vault.notes.set('B.md', note('B.md', { title: 'Called' }))
    expect(listedIn(cache, vault)).toEqual([])
  })

  it('checks again, when the saved views change, the notes whose query names one', () => {
    const vault = vaultOf({ 'A.md': '```stone\nview: Reading\n```\n', 'B.md': 'Text' })
    const cache = new ProblemsCache()
    expect(listedIn(cache, vault, ['Reading'])).toEqual([])
    checked.mockClear()
    listedIn(cache, vault, ['Reading'])
    expect(checked).not.toHaveBeenCalled()
    expect(listedIn(cache, vault, ['Writing'])).toEqual(['A.md'])
    expect(checkedPaths()).toEqual(['A.md'])
  })

  it('checks again the notes that follow a markdown link to a path that comes or goes', () => {
    const vault = vaultOf({ 'A.md': 'See [the plan](Plan.md)', 'B.md': 'Text' })
    const cache = new ProblemsCache()
    expect(listedIn(cache, vault)).toEqual(['A.md'])
    checked.mockClear()
    vault.notes.set('Plan.md', note('Plan.md'))
    vault.contents.set('Plan.md', 'The plan')
    expect(listedIn(cache, vault)).toEqual([])
    expect(checkedPaths().sort()).toEqual(['A.md', 'Plan.md'])
  })

  it('checks a text the notes do not list yet, with no frontmatter error', () => {
    const vault = vaultOf({ 'A.md': 'Plain' })
    vault.contents.set('Loose.md', 'See [[Nowhere]]')
    expect(listedIn(new ProblemsCache(), vault)).toEqual(['Loose.md'])
  })

  it('reads a note’s frontmatter error with its text', () => {
    const vault = vaultOf({ 'A.md': '---\nbad: [\n---\nText' })
    vault.notes.set('A.md', note('A.md', { frontmatterError: { message: 'Unclosed list', line: 2 } }))
    const [found] = new ProblemsCache().problems(vault.notes, vault.contents, [])
    expect(found.problems[0].message).toContain('Unclosed list')
  })
})

describe('ProblemsCache, for any run of saves', () => {
  const texts = fc.constantFrom(
    'See [[A]]', 'See [[B#Part]]', 'See [[Nowhere]]', '# Part\n', 'Plain', 'See [[C#^id]]', 'See [[Bee]]',
    'See [it](B.md)', '```stone\nview: Reading\n```\n'
  )
  const save = fc.record({
    relPath: fc.constantFrom('A.md', 'B.md', 'C.md'),
    text: texts,
    headings: fc.subarray(['Part', 'Other']),
    blocks: fc.subarray(['id']),
    aliases: fc.subarray(['Bee']),
    views: fc.subarray(['Reading', 'Writing'])
  })

  it('lists what finding every note’s problems afresh lists', () => {
    fc.assert(
      fc.property(fc.array(save, { maxLength: 12 }), (saves) => {
        const vault = vaultOf({ 'A.md': 'Plain', 'B.md': 'Plain', 'C.md': 'Plain' })
        const cache = new ProblemsCache()
        for (const { relPath, text, headings, blocks, aliases, views } of saves) {
          vault.contents.set(relPath, text)
          const anchors = { headings: headings.map((h) => ({ text: h })), blocks: blocks.map((id) => ({ id })) }
          vault.notes.set(relPath, note(relPath, { ...anchors, aliases }))
          expect(cache.problems(vault.notes, vault.contents, views)).toEqual(
            new ProblemsCache().problems(vault.notes, vault.contents, views)
          )
        }
      })
    )
  })
})
