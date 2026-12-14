/**
 * A callout's type may hold a hyphen, as Obsidian's custom callouts do: `> [!custom-question-type]` (PROGRESS.md
 * decision 324). Only letters, digits and `_` were read, so such a callout was a plain quote that printed its marker,
 * in the editor and in the export.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { CALLOUT_OPEN_RE } from '../../src/renderer/src/editor/line-facts'
import { calloutTypeTitle, markdownToHtml } from '../../src/shared/markdown-html'

const html = (markdown: string): string => markdownToHtml(markdown).html

describe('a callout whose type holds a hyphen (decision 324)', () => {
  it('opens a callout in the editor, with its fold mark read apart', () => {
    expect(CALLOUT_OPEN_RE.exec('> [!custom-question-type] Why?')?.[2]).toBe('custom-question-type')
    expect(CALLOUT_OPEN_RE.exec('> [!my-tip]- Folded')?.slice(2, 4)).toEqual(['my-tip', '-'])
  })

  it('is a callout in the export, titled by its words or its type', () => {
    expect(html('> [!my-tip] Remember\n> body')).toBe(
      '<div class="callout callout--info"><p><strong>Remember</strong></p>\n<p>body</p></div>'
    )
    expect(html('> [!custom-question-type]\n> x')).toBe(
      '<div class="callout callout--info"><p><strong>Custom-question-type</strong></p>\n<p>x</p></div>'
    )
  })
})

describe('a callout whose type holds a hyphen, for any type (decision 324)', () => {
  const type = fc.stringMatching(/^[a-z][a-z0-9]{0,6}(?:-[a-z0-9]{1,6}){1,3}$/)

  it('is read whole and never printed', () => {
    fc.assert(
      fc.property(type, (kind) => {
        expect(CALLOUT_OPEN_RE.exec(`> [!${kind}] Title`)?.[2]).toBe(kind)
        expect(html(`> [!${kind}] Title\n> body`)).not.toContain('[!')
      })
    )
  })
})

describe('Obsidian’s callout types and their aliases, exported (third audit, editor 9)', () => {
  const TONES: Record<string, string[]> = {
    info: ['note', 'info', 'todo', 'abstract', 'summary', 'tldr', 'question', 'help', 'faq', 'example'],
    tip: ['tip', 'hint', 'important', 'success', 'check', 'done'],
    warn: ['warning', 'caution', 'attention'],
    danger: ['danger', 'error', 'bug', 'failure', 'fail', 'missing'],
    quote: ['quote', 'cite']
  }

  it('are each painted in their type’s tone', () => {
    for (const [tone, kinds] of Object.entries(TONES)) {
      for (const kind of kinds) {
        expect([kind, html(`> [!${kind}] Title\n> body`)]).toEqual([kind, expect.stringContaining(`callout--${tone}`)])
      }
    }
  })
})

describe('the title of a callout written with none (third audit, editor 10)', () => {
  it('is its type with a capital, in the editor as in the export', () => {
    expect(['note', 'faq', 'my-tip'].map(calloutTypeTitle)).toEqual(['Note', 'Faq', 'My-tip'])
    expect(html('> [!faq]\n> body')).toContain('<strong>Faq</strong>')
  })
})
