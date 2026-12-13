import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { fileLink, filePathOf, markdownLinkGoal, markdownPath } from '../../src/shared/markdown-link'

const vault = (...relPaths: string[]) => (relPath: string): boolean => relPaths.some((p) => p.toLowerCase() === relPath.toLowerCase())

describe('markdownLinkGoal, where following [text](href) goes (decision 194)', () => {
  it('sends an address with a scheme to the browser', () => {
    expect(markdownLinkGoal('https://example.org/a?b=1#c', 'Plans/From.md', vault())).toEqual({ kind: 'web', url: 'https://example.org/a?b=1#c' })
    expect(markdownLinkGoal('mailto:ann@example.org', 'From.md', vault())).toEqual({ kind: 'web', url: 'mailto:ann@example.org' })
    expect(markdownLinkGoal('<https://example.org/a b>', 'From.md', vault())).toEqual({ kind: 'web', url: 'https://example.org/a b' })
  })

  it('finds a note beside the one linking first', () => {
    expect(markdownLinkGoal('Plan.md', 'Plans/From.md', vault('Plans/Plan.md', 'Plan.md'))).toEqual({ kind: 'note', target: 'Plans/Plan' })
    expect(markdownLinkGoal('../Up.md', 'Plans/Deep/From.md', vault('Plans/Up.md'))).toEqual({ kind: 'note', target: 'Plans/Up' })
    expect(markdownLinkGoal('My%20Plan.md', 'Plans/From.md', vault('Plans/My Plan.md'))).toEqual({ kind: 'note', target: 'Plans/My Plan' })
    expect(markdownLinkGoal('Plans/Plan.md', 'From.md', vault('Plans/Plan.md'))).toEqual({ kind: 'note', target: 'Plans/Plan' })
  })

  it('reads any other path from the vault root, or as a name, as a wikilink is read', () => {
    expect(markdownLinkGoal('Work/Site.md', 'Notes/From.md', vault('Work/Site.md'))).toEqual({ kind: 'note', target: 'Work/Site' })
    expect(markdownLinkGoal('/Work/Site.md', 'Notes/From.md', vault('Work/Site.md'))).toEqual({ kind: 'note', target: 'Work/Site' })
    expect(markdownLinkGoal('Site.md', 'Notes/From.md', vault())).toEqual({ kind: 'note', target: 'Site' })
  })

  it('keeps a path that starts with a dot beside the note, even before the note exists', () => {
    expect(markdownLinkGoal('./New.md', 'Plans/From.md', vault())).toEqual({ kind: 'note', target: 'Plans/New' })
    expect(markdownLinkGoal('../New.md', 'Plans/From.md', vault())).toEqual({ kind: 'note', target: 'New' })
  })

  it('keeps the heading it points at', () => {
    expect(markdownLinkGoal('Plan.md#set-up', 'Plans/From.md', vault('Plans/Plan.md'))).toEqual({ kind: 'note', target: 'Plans/Plan#set-up' })
    expect(markdownLinkGoal('#set-up', 'Plans/From.md', vault())).toEqual({ kind: 'note', target: 'Plans/From#set-up' })
  })

  it('goes nowhere for a path out of the vault', () => {
    expect(markdownLinkGoal('../../Out.md', 'Plans/From.md', vault())).toBeNull()
    expect(markdownLinkGoal('', 'From.md', vault())).toBeNull()
  })

  it('takes an escape that starts no letter as written (decision 483)', () => {
    expect(markdownLinkGoal('Bad%E0.md', 'From.md', vault())).toEqual({ kind: 'note', target: 'Bad%E0' })
  })
})

describe('a markdown link to a file that is not a note (decision 371)', () => {
  it('goes to the file, its path read as an embed reads it, unescaped', () => {
    const report = { kind: 'file', path: 'files/report.pdf' }
    expect(markdownLinkGoal('files/report.pdf', 'Plans/From.md', vault())).toEqual(report)
    expect(markdownLinkGoal('<my pic.png>', 'From.md', vault())).toEqual({ kind: 'file', path: 'my pic.png' })
    const script = { kind: 'file', path: '/Tools/run me.sh' }
    expect(markdownLinkGoal('/Tools/run%20me.sh', 'From.md', vault())).toEqual(script)
  })

  it('goes nowhere for a name a note may have, and takes an escape that starts no letter as written (483)', () => {
    expect(markdownLinkGoal('Plans/Road', 'From.md', vault())).toBeNull()
    expect(markdownLinkGoal('Bad%E0.pdf', 'From.md', vault())).toEqual({ kind: 'file', path: 'Bad%E0.pdf' })
  })
})

describe('a markdown link Stone writes to a file, for any file (decision 371)', () => {
  it('goes to that file', () => {
    const base = fc.stringMatching(/^[A-Za-z0-9 ()&#%?_-]{1,10}$/)
    fc.assert(
      fc.property(base, fc.constantFrom('pdf', 'png', 'sh', 'docx'), (name, ext) => {
        const file = `Files/${name}.${ext}`
        expect(markdownLinkGoal(markdownPath(file), 'From.md', vault())).toEqual({ kind: 'file', path: `/${file}` })
      })
    )
  })
})

describe('markdownLinkGoal, for any note beside the one linking', () => {
  it('opens that note by its path', () => {
    const name = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,12}$/)
    fc.assert(
      fc.property(name, name, (folder, note) => {
        const target = `${folder}/${note}`
        expect(markdownLinkGoal(`${encodeURIComponent(note)}.md`, `${folder}/From.md`, vault(`${target}.md`))).toEqual({ kind: 'note', target })
      })
    )
  })
})

describe('markdownPath, a vault file as a link’s destination (decision 198)', () => {
  it('escapes the brackets that would end the link early, as well as spaces', () => {
    expect(markdownPath('Attachments/Screenshot (2).png')).toBe('/Attachments/Screenshot%20%282%29.png')
  })

  it('escapes what would start a heading or a query, and leaves plain names alone', () => {
    expect(markdownPath('Files/Q&A #3?.pdf')).toBe('/Files/Q%26A%20%233%3F.pdf')
    expect(markdownPath('Files/plain.png')).toBe('/Files/plain.png')
  })
})

describe('a link to a library document (decision 267)', () => {
  it('escapes the path, so a space or a % does not end or break the link', () => {
    expect(fileLink('Soil study 50%.pdf', '/Users/ann/My Papers/Soil study 50%.pdf')).toBe(
      '[Soil study 50%.pdf](file:///Users/ann/My%20Papers/Soil%20study%2050%25.pdf)'
    )
  })

  it('is opened at the path it was written from', () => {
    expect(filePathOf('file:///Users/ann/My%20Papers/Soil%20study%2050%25.pdf')).toBe('/Users/ann/My Papers/Soil study 50%.pdf')
  })

  it('takes a % that starts no escape as written, as links copied before were', () => {
    expect(filePathOf('file:///Users/ann/Papers/deal-50%off.pdf')).toBe('/Users/ann/Papers/deal-50%off.pdf')
  })
})

describe('markdownPath, for any file name', () => {
  it('holds nothing that ends a link, and decodes back to the path', () => {
    const part = fc.string({ minLength: 1, maxLength: 12 }).filter((s) => !s.includes('/'))
    fc.assert(
      fc.property(fc.array(part, { minLength: 1, maxLength: 3 }), (parts) => {
        const written = markdownPath(parts.join('/'))
        expect(written).not.toMatch(/[\s()<>]/)
        expect(written.slice(1).split('/').map(decodeURIComponent)).toEqual(parts)
      })
    )
  })
})
