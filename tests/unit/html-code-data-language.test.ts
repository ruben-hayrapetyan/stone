/**
 * A code block's language named in an attribute, taken from HTML by the clipper or an import (PROGRESS.md decision
 * 401). Astro's highlighter and rehype-pretty-code, behind many Next.js blogs, write `data-language="ts"` on the
 * `<pre>` or its `<code>`, and Stone's own HTML export writes `data-lang`, where the clipper read only a class, so
 * the block came in with no language and Stone could not run it.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a code block’s language named in an attribute (decision 401)', () => {
  it('is read from the block, as Astro writes it', () => {
    const astro = '<pre class="astro-code github-dark" tabindex="0" data-language="ts"><code>let a = 1</code></pre>'
    expect(htmlToMarkdown(astro)).toBe('```ts\nlet a = 1\n```')
  })

  it('is read from its code, as rehype-pretty-code writes it', () => {
    const pretty = '<figure data-rehype-pretty-code-figure=""><pre><code data-language="python">x = 1</code></pre>'
    expect(htmlToMarkdown(`${pretty}</figure>`)).toBe('```python\nx = 1\n```')
  })

  it('is read as Stone’s own export writes it', () => {
    expect(htmlToMarkdown('<pre class="md-code" data-lang="js"><code>x</code></pre>')).toBe('```js\nx\n```')
  })

  it('gives way to a class naming one, and is none where it names plain text', () => {
    expect(htmlToMarkdown('<pre data-language="js"><code class="language-ts">x</code></pre>')).toBe('```ts\nx\n```')
    expect(htmlToMarkdown('<pre data-language="plaintext"><code>x</code></pre>')).toBe('```\nx\n```')
  })
})

describe('a code block’s language named in an attribute, for any language (decision 401)', () => {
  it('is the fence’s', () => {
    const language = fc.stringMatching(/^[a-z][a-z0-9+#-]{0,8}$/).filter((name) => name !== 'plaintext')
    fc.assert(
      fc.property(language, fc.constantFrom('data-language', 'data-lang'), (name, attribute) => {
        expect(htmlToMarkdown(`<pre ${attribute}="${name}"><code>x</code></pre>`)).toBe(`\`\`\`${name}\nx\n\`\`\``)
      })
    )
  })
})
