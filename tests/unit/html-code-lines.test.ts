/**
 * A code block's lines, taken from HTML by the clipper or an import (PROGRESS.md decision 387). Blank lines were
 * squeezed with the note's own, so Python's two blank lines between functions came in as one, and the block was
 * trimmed as a whole, so a sample from inside a function lost its first line's indent.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('a code block’s lines, taken from HTML (decision 387)', () => {
  it('keep every blank line between them', () => {
    const python = 'def a():\n    pass\n\n\ndef b():\n    pass'
    expect(htmlToMarkdown(`<pre>${python}</pre>`)).toBe(`\`\`\`\n${python}\n\`\`\``)
    expect(htmlToMarkdown('<pre>a\n    \n    \nb</pre>')).toBe('```\na\n\n\nb\n```')
  })

  it('keep the first line’s indent, the blank lines around them going', () => {
    expect(htmlToMarkdown('<pre>  first\n    second</pre>')).toBe('```\n  first\n    second\n```')
    expect(htmlToMarkdown('<pre>\n\n  first\n\n</pre><p>After</p>')).toBe('```\n  first\n```\n\nAfter')
  })

  it('keep their blank lines in a list item and in a quote', () => {
    expect(htmlToMarkdown('<ul><li><pre>a\n\n\nb</pre></li></ul>')).toBe('- ```\n  a\n\n\n  b\n  ```')
    expect(htmlToMarkdown('<blockquote><pre>a\n\n\nb</pre></blockquote>')).toBe('> ```\n> a\n>\n>\n> b\n> ```')
  })
})

describe('a code block’s lines, taken from HTML, for any lines (decision 387)', () => {
  it('come in line for line', () => {
    const line = fc.tuple(fc.constantFrom('', '  ', '    '), fc.option(fc.stringMatching(/^[a-z]{1,6}$/)))
    const lines = fc
      .array(line.map(([indent, word]) => (word === null ? indent : `${indent}${word}`)), { maxLength: 8 })
      .filter((all) => all.some((text) => text.trim() !== ''))
    fc.assert(
      fc.property(lines, (all) => {
        const kept = all.map((text) => text.trimEnd())
        const first = kept.findIndex((text) => text !== '')
        const last = kept.findLastIndex((text) => text !== '')
        const code = kept.slice(first, last + 1).join('\n')
        expect(htmlToMarkdown(`<p>Before</p><pre>${all.join('\n')}</pre>`)).toBe(`Before\n\n\`\`\`\n${code}\n\`\`\``)
      })
    )
  })
})
