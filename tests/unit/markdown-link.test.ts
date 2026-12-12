import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownLinkGoal, markdownPath } from '../../src/shared/markdown-link'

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

  it('goes nowhere for what is not a note, a path out of the vault, or one that does not decode', () => {
    expect(markdownLinkGoal('files/report.pdf', 'Plans/From.md', vault())).toBeNull()
    expect(markdownLinkGoal('../../Out.md', 'Plans/From.md', vault())).toBeNull()
    expect(markdownLinkGoal('Bad%E0.md', 'From.md', vault())).toBeNull()
    expect(markdownLinkGoal('', 'From.md', vault())).toBeNull()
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
