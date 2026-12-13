/**
 * A line break written as `<br>` in code taken from HTML (PROGRESS.md decision 375). Medium and others write a code
 * block's lines apart with `<br>`, which was stripped with the other tags, so `const a = 1<br>const b = 2` came in
 * as `const a = 1const b = 2`.
 */
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a line break in code taken from HTML (decision 375)', () => {
  it('divides a code block’s lines', () => {
    expect(htmlToMarkdown('<pre><span>const a = 1<br>const b = 2</span></pre>')).toBe(
      '```\nconst a = 1\nconst b = 2\n```'
    )
    expect(htmlToMarkdown('<pre><code class="language-js">x = 1<br/>y = 2<BR />z</code></pre>')).toBe(
      '```js\nx = 1\ny = 2\nz\n```'
    )
  })

  it('is a space in code within a line, which holds no line break', () => {
    expect(htmlToMarkdown('<p>Run <code>npm<br>test</code> now</p>')).toBe('Run `npm test` now')
  })
})
