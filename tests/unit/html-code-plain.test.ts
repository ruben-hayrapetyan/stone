/**
 * A code block whose own class names plain text (PROGRESS.md decision 416). Notion's HTML export names every code
 * block given no language `language-Plain Text`, which a class reads as `language-Plain`, so each came in as code
 * in a language called "Plain"; Prism's `language-none` and Rouge's `language-plaintext` came in as languages
 * called "none" and "plaintext". The names a wrapper or an attribute gives for no language were already read as
 * none; a block's own class now is too.
 */
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a code block whose own class names plain text (decision 416)', () => {
  it('comes in with no language, from Notion', () => {
    expect(htmlToMarkdown('<pre class="code"><code class="language-Plain Text">plain words</code></pre>')).toBe(
      '```\nplain words\n```'
    )
  })

  it('comes in with no language, from Prism and Rouge', () => {
    expect(htmlToMarkdown('<pre class="language-none"><code>a</code></pre>')).toBe('```\na\n```')
    expect(htmlToMarkdown('<pre><code class="language-plaintext">b</code></pre>')).toBe('```\nb\n```')
  })

  it('keeps a language Notion names, in the case Notion writes it', () => {
    expect(htmlToMarkdown('<pre class="code"><code class="language-Python">x = 1</code></pre>')).toBe(
      '```Python\nx = 1\n```'
    )
  })
})
