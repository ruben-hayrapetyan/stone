/**
 * The notes a note links to, which the Links panel lists below the links to it (PROGRESS.md decision 606, the third
 * audit's files-search 12, built as the user chose on 2026-12-14). The panel's command said "links to and from this
 * note", and it listed only the links to it.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { buildLinkIndex, nameKey } from '../../src/shared/link-index'
import { outgoingLinks } from '../../src/shared/outgoing-links'

const index = buildLinkIndex([
  { relPath: 'Plan.md', title: 'Plan', aliases: ['The plan'] },
  { relPath: 'Projects/Website.md', title: 'Website', aliases: [] },
  { relPath: 'Notes.md', title: 'Notes', aliases: [] }
])
const from = (links: string[], embeds: string[] = []): ReturnType<typeof outgoingLinks> =>
  outgoingLinks({ relPath: 'Notes.md', links, embeds }, index)

describe('the notes a note links to (decision 606)', () => {
  it('are the notes its links and embeds reach, each once, in the order first linked', () => {
    expect(from(['Website', 'Plan', 'website'], ['The plan'])).toEqual({
      notes: ['Projects/Website.md', 'Plan.md'],
      missing: []
    })
  })

  it('are reached through a heading or a block in them', () => {
    expect(from(['Plan#Goals', 'Website^intro']).notes).toEqual(['Plan.md', 'Projects/Website.md'])
  })

  it('leave out the note itself, its own headings, and pictures and other files', () => {
    expect(from(['Notes', '#Top', '^block', ' '], ['beach.png', 'Report.pdf'])).toEqual({ notes: [], missing: [] })
  })

  it('name the notes linked to that are not there yet, each once, as first written', () => {
    expect(from(['Ideas', 'Plan', 'ideas#Later', 'Someday'])).toEqual({
      notes: ['Plan.md'],
      missing: ['Ideas', 'Someday']
    })
  })
})

describe('the notes a note links to, for any links (decision 606)', () => {
  it('are each listed once, never the note itself, and every name not there yet once', () => {
    const name = fc.constantFrom('Plan', 'plan', 'The plan', 'Website', 'Notes', 'Ideas', 'ideas', '#Top', 'x.png')
    const target = fc.tuple(name, fc.constantFrom('', '#Goals', '^b')).map(([base, rest]) => base + rest)
    fc.assert(
      fc.property(fc.array(target), fc.array(target), (links, embeds) => {
        const { notes, missing } = from(links, embeds)
        expect(new Set(notes).size).toBe(notes.length)
        expect(notes).not.toContain('Notes.md')
        expect(new Set(missing.map(nameKey)).size).toBe(missing.length)
        expect(missing.every((gone) => nameKey(gone) === 'ideas')).toBe(true)
      })
    )
  })
})
