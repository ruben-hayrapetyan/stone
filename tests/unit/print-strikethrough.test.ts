/**
 * Struck text in a printed or exported note, read as the editor reads it (PROGRESS.md decision 392). Print took
 * struck text to hold no `~`, so "~~about ~5 minutes~~" printed with its marks and nothing struck; and it struck
 * `~~ a ~~`, whose marks do not hug its words, which the editor leaves as written.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const printed = (markdown: string): string => markdownToHtml(markdown).html

describe('printed struck text (decision 392)', () => {
  it('holds a lone tilde', () => {
    expect(printed('~~about ~5 minutes~~ now')).toBe('<p><del>about ~5 minutes</del> now</p>')
  })

  it('is not struck where its marks do not hug its words', () => {
    expect(printed('~~ a ~~ and ~~b ~~')).toBe('<p>~~ a ~~ and ~~b ~~</p>')
  })
})

describe('printed struck text, for any words and tildes (decision 392)', () => {
  it('is struck as the editor strikes it', () => {
    const text = fc.stringMatching(/^[a-z](?:[a-z ~]*[a-z])?$/).filter((words) => !words.includes('~~'))
    fc.assert(
      fc.property(text, (words) => {
        expect(printed(`~~${words}~~`)).toBe(`<p><del>${words}</del></p>`)
      })
    )
  })
})
