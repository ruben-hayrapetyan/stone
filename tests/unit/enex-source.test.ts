/**
 * An Evernote web clip keeps the page it came from (PROGRESS.md decision 503). Evernote writes it as the note's
 * `<source-url>`, which the import dropped, while Stone's own clipper writes it as `source:`. The note's frontmatter
 * now holds it, as a clip's does: date, source, tags.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { enexFrontmatter, enexNote } from '../../src/main/enex-notes'

const attributes = (inside: string): string => `<note-attributes><source>web.clip7</source>${inside}</note-attributes>`
const xml = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

describe('an Evernote note’s source (decision 503)', () => {
  it('is the page a clip came from, as written in its attributes', () => {
    const block = `<title>Recipe</title>${attributes('<source-url> https://x.com/a?b=1&amp;c=2 </source-url>')}`
    expect(enexNote(block).source).toBe('https://x.com/a?b=1&c=2')
  })

  it('is not an attachment’s own address, and is none when the note has none', () => {
    const picture =
      '<resource><resource-attributes><source-url>https://x.com/cat.png</source-url></resource-attributes></resource>'
    expect(enexNote(`<title>Cat</title>${picture}${attributes('')}`).source).toBeNull()
    expect(enexNote('<title>Plain</title>').source).toBeNull()
    expect(enexNote(`<title>Blank</title>${attributes('<source-url> </source-url>')}`).source).toBeNull()
  })
})

describe('an Evernote note’s frontmatter (decisions 418, 503)', () => {
  it('holds its day, its source and its tags, in the order a clip’s are written', () => {
    const note = { created: '2026-12-01', source: 'https://x.com/a', tags: ['big-plans', 'work'] }
    const written = '---\ndate: 2026-12-01\nsource: https://x.com/a\ntags: [big-plans, work]\n---\n\n'
    expect(enexFrontmatter(note)).toBe(written)
  })

  it('holds only what the note has, and is nothing when it has none', () => {
    const sourceOnly = { created: null, source: 'https://x.com/a', tags: [] }
    expect(enexFrontmatter(sourceOnly)).toBe('---\nsource: https://x.com/a\n---\n\n')
    expect(enexFrontmatter({ created: null, source: null, tags: [] })).toBe('')
  })

  it('quotes a source YAML would misread', () => {
    expect(enexFrontmatter({ created: null, source: 'notes #1', tags: [] })).toBe("---\nsource: 'notes #1'\n---\n\n")
  })
})

describe('an Evernote note’s source, for any address (decision 503)', () => {
  it('is that address', () => {
    fc.assert(
      fc.property(fc.webUrl({ withQueryParameters: true, withFragments: true }), (url) => {
        expect(enexNote(`<title>T</title>${attributes(`<source-url>${xml(url)}</source-url>`)}`).source).toBe(url)
      })
    )
  })
})
