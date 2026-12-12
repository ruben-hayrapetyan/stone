import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { missingPart, previewOf } from '../../src/shared/link-preview'

const NOTE = [
  '---',
  'status: draft',
  '---',
  '# Long',
  '',
  'Intro.',
  '',
  '## Part 1',
  '',
  'First part. ^first',
  '',
  '### Detail',
  '',
  'A detail.',
  '',
  '## Part 2',
  '',
  'Second part.',
  ''
].join('\n')

describe('what a preview of a link shows', () => {
  it('is the whole note but its frontmatter and the heading its title is, for a link to the note', () => {
    expect(previewOf(NOTE, 'Long', 'Long')).toEqual({
      title: 'Long',
      body: NOTE.slice(NOTE.indexOf('Intro.')).trim(),
      missing: false
    })
  })

  it('is the section under a heading, without the heading line, for a link to a heading', () => {
    expect(previewOf(NOTE, 'Long', 'Long#Part 1')).toEqual({
      title: 'Long › Part 1',
      body: 'First part. ^first\n\n### Detail\n\nA detail.',
      missing: false
    })
  })

  it('is the subsection for a link through a heading to one under it', () => {
    expect(previewOf(NOTE, 'Long', 'Long#Part 1#Detail')).toEqual({ title: 'Long › Part 1 › Detail', body: 'A detail.', missing: false })
  })

  it('is the block without its anchor for a link to a block', () => {
    expect(previewOf(NOTE, 'Long', 'Long#^first')).toEqual({ title: 'Long › ^first', body: 'First part.', missing: false })
  })

  it('says the part is missing when the note has no such heading or block', () => {
    expect(previewOf(NOTE, 'Long', 'Long#Part 9')).toEqual({ title: 'Long › Part 9', body: '', missing: true })
    expect(previewOf(NOTE, 'Long', 'Long#^gone')).toEqual({ title: 'Long › ^gone', body: '', missing: true })
  })

  it('keeps the first line of a block that is not a heading', () => {
    expect(previewOf('Just a line. ^only', 'Bare', 'Bare#^only').body).toBe('Just a line.')
  })
})

describe('the text under a preview’s title (decision 368)', () => {
  it('leaves out the heading the title was taken from, as the note shows it', () => {
    expect(previewOf('# Site two\n\nThe second site.\n', 'Site two', 'Site (3)')).toEqual({
      title: 'Site two',
      body: 'The second site.',
      missing: false
    })
    expect(previewOf('---\nstatus: draft\n---\n# **Site** two #\nThe second site.', 'Site two', 'Site (3)').body).toBe(
      'The second site.'
    )
  })

  it('keeps a heading that is not the title, or not at the top', () => {
    expect(previewOf('# Other\n\nText.', 'Name', 'Name').body).toBe('# Other\n\nText.')
    expect(previewOf('Intro.\n\n# Name\n\nMore.', 'Name', 'Name').body).toBe('Intro.\n\n# Name\n\nMore.')
  })
})

describe('the text under a preview’s title, for any title and text (decision 368)', () => {
  it('is the text after the heading the title was taken from', () => {
    const title = fc.stringMatching(/^[A-Za-z0-9]+( [A-Za-z0-9]+){0,3}$/)
    const text = fc.string().filter((written) => !written.includes('#'))
    fc.assert(
      fc.property(title, text, (name, written) => {
        expect(previewOf(`# ${name}\n\n${written}`, name, 'Any').body).toBe(written.trim())
      })
    )
  })
})

describe('what a preview says when the part is missing', () => {
  it('names the heading', () => {
    expect(missingPart('Long#Part 9')).toBe('That note has no "Part 9".')
  })

  it('names the block', () => {
    expect(missingPart('Long#^gone')).toBe('That note has no "^gone".')
  })
})

describe('what a preview of a link shows, for any note', () => {
  it('is the whole note for a link without a heading or block', () => {
    fc.assert(
      fc.property(fc.string().filter((text) => !text.includes('#')), (text) => {
        const body = text.replace(/^---[\s\S]*?---\n?/, '').trim()
        expect(previewOf(text, 'Any', 'Any')).toEqual({ title: 'Any', body, missing: false })
      })
    )
  })

  it('is a part of the note, or nothing, for a link to a heading', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('# A', '## B', 'text', '', 'more ^id'), { maxLength: 12 }), fc.constantFrom('A', 'B', 'C'), (lines, heading) => {
        const note = lines.join('\n')
        const preview = previewOf(note, 'Any', `Any#${heading}`)
        expect(preview.missing).toBe(!lines.includes(`# ${heading}`) && !lines.includes(`## ${heading}`))
        expect(note.includes(preview.body)).toBe(true)
      })
    )
  })
})

describe('the frontmatter a preview leaves out (decision 261)', () => {
  it('is the block the index reads, not text up to the first three dashes', () => {
    expect(previewOf('---\nsummary: Q1 --- Q2\n---\nBody text\n', 'Note', 'Note').body).toBe('Body text')
    expect(previewOf('---\ntitle: A\n--- \nBody text\n', 'Note', 'Note').body).toBe('Body text')
  })
})
