/**
 * A highlight in a printed or exported note, read as the editor reads it (PROGRESS.md decision 391). Print took a
 * highlight to hold no `=` at all, so one holding a link or a wikilink, whose HTML carries `href=` or `class=`, or
 * plain text such as `a = b`, printed with its `==` around it and no highlight.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const printed = (markdown: string): string => markdownToHtml(markdown).html

describe('a printed highlight (decision 391)', () => {
  it('holds a link, a wikilink and an equals sign', () => {
    expect(printed('==a [x](https://y.com) c==')).toBe('<p><mark>a <a href="https://y.com">x</a> c</mark></p>')
    expect(printed('==see [[Note]]==')).toBe('<p><mark>see <span class="wikilink">Note</span></mark></p>')
    expect(printed('==a = b==')).toBe('<p><mark>a = b</mark></p>')
  })

  it('is no highlight where the editor draws none', () => {
    expect(printed('== a== and ==b ==')).toBe('<p>== a== and ==b ==</p>')
  })
})

describe('a printed highlight, for any words and equals signs (decision 391)', () => {
  it('is drawn as the editor draws it', () => {
    const text = fc.stringMatching(/^[a-z](?:[a-z =]*[a-z])?$/).filter((words) => !words.includes('=='))
    fc.assert(
      fc.property(text, (words) => {
        expect(printed(`==${words}==`)).toBe(`<p><mark>${words}</mark></p>`)
      })
    )
  })
})
