/**
 * Inline code shows what was typed (PROGRESS.md decision 218). The editor drew links, embeds, highlights,
 * underlines, subscripts, coloured text, images and footnotes inside a code span, hiding the very syntax the
 * span was written to show: `[[Tgt]]` read "Tgt" and `a==b && c==d` lost its `==`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const IN_CODE = [
  '[[Tgt]]',
  '![[pic.png]]',
  'a==b && c==d',
  '<sub>x</sub>',
  '<u>y</u>',
  '<span style="color: #ff0000">r</span>',
  '![i](p.png)',
  'see^[foot]',
  'div #main',
  '[^abc]'
]

const NOTE = `${IN_CODE.map((code) => `\`${code}\``).join(' and ')}\n\nOut of code: [[Tgt]] and ==hi==.\n\nEnd.\n`

beforeAll(() => {
  writeVault(vault, { 'Tgt.md': '# Tgt\n', 'Code.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Code.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const shown = (selector: string): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.note[data-focused="true"] .cm-content ${selector}')].map((e) => e.textContent)`)
    .value as string[]

describe('inline code (decision 218)', () => {
  it('shows each span as typed, with the caret elsewhere', async () => {
    ok(dir, 'run', 'focus-note')
    ok(dir, 'select', String(NOTE.length), String(NOTE.length))
    const spans = await until(() => shown('.tok-code'), (found) => found.length >= IN_CODE.length)
    expect(spans).toEqual(IN_CODE)
  })

  it('draws no tag or footnote reference from inside code', () => {
    expect(shown('.tok-tag')).toEqual([])
    expect(shown('.tok-footnote')).toEqual([])
  })

  it('still draws a link and a highlight outside code', () => {
    expect(shown('.tok-wikilink')).toEqual(['Tgt'])
    expect(shown('.tok-highlight')).toEqual(['hi'])
  })
})
