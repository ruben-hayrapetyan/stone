/**
 * The language of a code block a page names on a wrapper around it, taken from HTML by the clipper or an import
 * (PROGRESS.md decision 389). GitHub, Jekyll's Rouge, MkDocs, Sphinx and Hexo put it on a `<div>` or `<figure>`
 * around the `<pre>`, so a clipped README's Python came in with no language, and Stone could not run it.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a code block’s language on a wrapper (decision 389)', () => {
  it('is read from GitHub’s, Rouge’s, MkDocs’s, Sphinx’s and Hexo’s', () => {
    const github = '<div class="highlight highlight-source-python notranslate" dir="auto"><pre>f()</pre></div>'
    expect(htmlToMarkdown(github)).toBe('```python\nf()\n```')
    const rouge = '<div class="language-ruby highlighter-rouge"><div class="highlight"><pre class="highlight"><code>a\n'
    expect(htmlToMarkdown(`${rouge}</code></pre></div></div>`)).toBe('```ruby\na\n```')
    expect(htmlToMarkdown('<div class="language-js highlight"><pre><span></span><code>a</code></pre></div>')).toBe(
      '```js\na\n```'
    )
    expect(htmlToMarkdown('<div class="highlight-python3 notranslate"><div class="highlight"><pre>a</pre>')).toBe(
      '```python3\na\n```'
    )
    expect(htmlToMarkdown('<figure class="highlight js"><pre>a()</pre></figure>')).toBe('```js\na()\n```')
  })

  it('is read past a wrapper that names nothing', () => {
    expect(htmlToMarkdown('<div class="language-go"><div><pre>x</pre></div></div>')).toBe('```go\nx\n```')
  })

  it('gives way to the language the block names itself', () => {
    const html = '<div class="language-ruby"><pre><code class="language-python">x</code></pre></div>'
    expect(htmlToMarkdown(html)).toBe('```python\nx\n```')
  })

  it('is no language when the wrapper names none', () => {
    expect(htmlToMarkdown('<div class="highlight-default"><pre>x</pre></div>')).toBe('```\nx\n```')
    expect(htmlToMarkdown('<figure class="highlight plaintext"><pre>x</pre></figure>')).toBe('```\nx\n```')
    expect(htmlToMarkdown('<div class="highlighter-rouge highlight-text-html-basic"><pre>x</pre></div>')).toBe(
      '```\nx\n```'
    )
  })

  it('is read only from wrappers that open just before the block', () => {
    expect(htmlToMarkdown('<div class="language-js"><p>Copy</p><pre>x</pre></div>')).toBe('Copy\n\n```\nx\n```')
  })
})

describe('a code block’s language on a wrapper, for any language and depth (decision 389)', () => {
  it('is read from the nearest wrapper that names one', () => {
    const name = fc.stringMatching(/^[a-z][a-z0-9]{0,7}$/).filter((word) => !/^(?:default|none|plaintext)$/.test(word))
    fc.assert(
      fc.property(name, fc.integer({ min: 0, max: 3 }), (language, depth) => {
        const html = `<div class="language-${language}">${'<div class="x">'.repeat(depth)}<pre>a</pre>`
        expect(htmlToMarkdown(html)).toBe(`\`\`\`${language}\na\n\`\`\``)
      })
    )
  })
})
