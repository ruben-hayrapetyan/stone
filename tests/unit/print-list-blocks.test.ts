/**
 * A code block, a quote or a table indented under a list item, printed or exported as HTML (PROGRESS.md decision
 * 380). Each closed the list, so step-by-step notes printed their code after the list with its indent kept, and the
 * next step began a list of its own.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

// The page without the line breaks between its blocks; a code block keeps its own.
const html = (markdown: string): string =>
  markdownToHtml(markdown).html.replace(/<code>[\s\S]*?<\/code>|\n/g, (part) => (part === '\n' ? '' : part))

describe('a block indented under a list item, printed (decision 380)', () => {
  it('goes into the item: a code block with its indent taken off', () => {
    expect(html('1. Install:\n\n   ```sh\n   npm i\n     --save\n   ```\n2. Run.')).toBe(
      '<ol start="1"><li>Install:<pre class="md-code" data-lang="sh"><code>npm i\n  --save</code></pre></li>' +
        '<li>Run.</li></ol>'
    )
    expect(html('- a\n  ```\n  x\n  ```\n- b')).toBe(
      '<ul><li>a<pre class="md-code"><code>x</code></pre></li><li>b</li></ul>'
    )
  })

  it('goes into the item: a quote and a table', () => {
    expect(html('- a\n  > said\n- b\n  | x |\n  | - |\n  | 1 |\n- c')).toBe(
      '<ul><li>a<blockquote><p>said</p></blockquote></li><li>b<table><thead><tr><th>x</th></tr></thead>' +
        '<tbody><tr><td>1</td></tr></tbody></table></li><li>c</li></ul>'
    )
  })

  it('leaves the list open to indented text after it, and ends it at text that is not', () => {
    expect(html('- a\n  ```\n  x\n  ```\n  more\n\nAfter.')).toBe(
      '<ul><li>a<pre class="md-code"><code>x</code></pre><p>more</p></li></ul><p>After.</p>'
    )
    expect(html('- a\n  ```\n  x\n  ```\nAfter.')).toBe(
      '<ul><li>a<pre class="md-code"><code>x</code></pre></li></ul><p>After.</p>'
    )
  })

  it('does not go into an item when it is not indented under it', () => {
    expect(html('- a\n```\nx\n```\n- b\n> q')).toBe(
      '<ul><li>a</li></ul><pre class="md-code"><code>x</code></pre><ul><li>b</li></ul><blockquote><p>q</p></blockquote>'
    )
  })
})

describe('an indented code block, printed (decision 380)', () => {
  it('takes its fence’s indent off each line, and no more', () => {
    expect(html('  ```\n  a\n    b\n c\n  ```')).toBe('<pre class="md-code"><code>a\n  b\nc</code></pre>')
  })
})

describe('a list whose items hold code, printed, for any items (decision 380)', () => {
  const item = fc.tuple(fc.stringMatching(/^[a-z]{1,6}$/), fc.option(fc.stringMatching(/^[a-z]{1,6}$/)))

  it('is one list, each code block in its own item', () => {
    fc.assert(
      fc.property(fc.array(item, { minLength: 1, maxLength: 5 }), fc.constantFrom('\n', '\n\n'), (items, gap) => {
        const markdown = items
          .map(([word, code]) => `- ${word}${code === null ? '' : `${gap}  \`\`\`\n  ${code}\n  \`\`\``}`)
          .join(gap)
        const pre = (code: string | null): string =>
          code === null ? '' : `<pre class="md-code"><code>${code}</code></pre>`
        const expected = items.map(([word, code]) => `<li>${word}${pre(code)}</li>`).join('')
        expect(html(markdown)).toBe(`<ul>${expected}</ul>`)
      })
    )
  })
})
