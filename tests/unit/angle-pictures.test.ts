/**
 * A picture or a link whose path sits in angle brackets, `![pic](<My picture.png>)`, is drawn and printed as the
 * same one written with `%20` is (PROGRESS.md decision 292). Decision 291 made such a link count; the editor still
 * showed the picture as its markdown, resizing it did nothing, the export printed both as text, and the word count
 * took the path for words.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { withEmbedWidth } from '../../src/shared/attachments'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { linkAddress } from '../../src/shared/markdown-link'
import { countWords } from '../../src/shared/word-count'

const html = (markdown: string): string => markdownToHtml(markdown).html

describe('a path in angle brackets (decision 292)', () => {
  it('is a picture in the export, alone on its line or in a sentence', () => {
    expect(html('![pic](<My picture.png>)')).toBe(html('![pic](My%20picture.png)'))
    expect(html('![pic](<My picture.png> "A title")')).toBe(html('![pic](My%20picture.png)'))
    expect(html('Look: ![pic](<My picture.png>) here.')).toBe(html('Look: ![pic](My%20picture.png) here.'))
  })

  it('is a link in the export, its spaces escaped in the address', () => {
    expect(html('See [the plan](<My Plan.md>).')).toBe('<p>See <a href="My%20Plan.md">the plan</a>.</p>')
    expect(html("See [the plan](<My Plan.md> 'Plan').")).toBe('<p>See <a href="My%20Plan.md">the plan</a>.</p>')
    expect(html('See [a & b](<a&b.md>).')).toBe('<p>See <a href="a&amp;b.md">a &amp; b</a>.</p>')
  })

  it('addresses the path as the same one written with %20 does', () => {
    expect(linkAddress('<My picture.png>')).toBe('My%20picture.png')
    expect(linkAddress('My%20picture.png "A title"')).toBe('My%20picture.png')
  })

  it('keeps its size when the picture is resized', () => {
    expect(withEmbedWidth('![pic](<My picture.png>)', 300)).toBe('![pic|300](<My picture.png>)')
    expect(withEmbedWidth("![pic|300](<My picture.png> 'A title')", null)).toBe("![pic](<My picture.png> 'A title')")
  })

  it('is no words in the word count', () => {
    expect(countWords('See [the plan](<My Plan.md>) and ![pic](<My picture.png>).')).toBe(5)
    expect(countWords('See [the plan](<My Plan.md> "The plan").')).toBe(3)
  })
})

describe('a path in angle brackets, for any name (decision 292)', () => {
  const name = fc.stringMatching(/^[A-Za-z][A-Za-z0-9 ]{0,12}$/).map((text) => text.trim()).filter((text) => text !== '')

  it('reads as the same path written with %20', () => {
    fc.assert(
      fc.property(name, (written) => {
        const bare = written.replace(/ /g, '%20')
        expect(html(`![x](<${written}.png>)`)).toBe(html(`![x](${bare}.png)`))
        expect(html(`A [x](<${written}.md>) b`)).toBe(html(`A [x](${bare}.md) b`))
        expect(countWords(`A [x](<${written}.md>) b`)).toBe(countWords(`A [x](${bare}.md) b`))
      })
    )
  })
})
