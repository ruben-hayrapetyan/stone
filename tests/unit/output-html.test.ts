import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { outputHtml, outputsMatched, type BlockOutput } from '../../src/shared/output-html'
import { markdownToHtml } from '../../src/shared/markdown-html'

const base64 = (text: string): string => Buffer.from(text, 'utf8').toString('base64')

describe('a block’s output as an export shows it (decision 663)', () => {
  it('writes text and errors as one run of text, the errors marked and everything escaped', () => {
    const html = outputHtml([
      { stream: 'out', text: 'a < b\n' },
      { stream: 'err', text: 'oops & more\n' },
      { stream: 'in', text: 'typed\n' }
    ])
    expect(html).toBe(
      '<div class="md-output"><pre class="md-output__text">a &lt; b\n' +
        '<span class="md-output__err">oops &amp; more\n</span>typed\n</pre></div>'
    )
  })

  it('draws a picture the block sent as an image', () => {
    const html = outputHtml([{ stream: 'display', text: '', display: { mime: 'image/png', data: 'iVBORw0KGgo=' } }])
    expect(html).toBe(
      '<div class="md-output"><img class="md-output__picture" alt="A picture the block drew" ' +
        'src="data:image/png;base64,iVBORw0KGgo="></div>'
    )
  })

  it('puts HTML the block sent in a frame that runs nothing, between text before and after it', () => {
    const table = '<table><tr><td>"1"</td></tr></table>'
    const html = outputHtml([
      { stream: 'out', text: 'before\n' },
      { stream: 'display', text: '', display: { mime: 'text/html', data: base64(table) } },
      { stream: 'out', text: 'after\n' }
    ])
    expect(html).toMatch(/^<div class="md-output"><pre class="md-output__text">before\n<\/pre><iframe /)
    expect(html).toContain('class="md-output__html" sandbox="allow-same-origin" title="HTML the block sent"')
    expect(html).toContain('&lt;td&gt;&quot;1&quot;&lt;/td&gt;')
    expect(html).toMatch(/<\/iframe><pre class="md-output__text">after\n<\/pre><\/div>$/)
  })

  it('writes nothing for a block that showed nothing', () => {
    expect(outputHtml([])).toBe('')
    expect(outputHtml([{ stream: 'out', text: '' }])).toBe('')
  })
})

describe('which output goes under which block (decision 663)', () => {
  const said = (text: string): BlockOutput['chunks'] => [{ stream: 'out', text }]

  it('gives a block the first output of the same language and code not given yet', () => {
    const matched = outputsMatched([
      { lang: 'python', code: 'print(1)', chunks: said('one\n') },
      { lang: 'python', code: 'print(1)', chunks: said('again\n') }
    ])
    expect(matched.take('python', 'print(1)')).toContain('one\n')
    expect(matched.take('python', 'print(1)')).toContain('again\n')
    expect(matched.take('python', 'print(1)')).toBe('')
  })

  it('reads the language as the fence names it, and the code with tabs as spaces and no trailing blanks', () => {
    const matched = outputsMatched([{ lang: 'Python title="x"', code: 'if a:\n\tb()  \n', chunks: said('ok\n') }])
    expect(matched.take('python', 'if a:\n    b()')).toContain('ok\n')
  })

  it('gives nothing to a block of another language or other code', () => {
    const matched = outputsMatched([{ lang: 'python', code: 'print(1)', chunks: said('one\n') }])
    expect(matched.take('bash', 'print(1)')).toBe('')
    expect(matched.take('python', 'print(2)')).toBe('')
  })
})

describe('a note’s HTML with its blocks’ output (decision 663)', () => {
  it('puts each output under its block', () => {
    const { html } = markdownToHtml('```python\nprint(1)\n```\n\nText\n', {
      outputs: [{ lang: 'python', code: 'print(1)', chunks: [{ stream: 'out', text: '1\n' }] }]
    })
    expect(html).toContain('</code></pre><div class="md-output"><pre class="md-output__text">1\n</pre></div>')
  })

  it('puts none under a figure, and none without outputs', () => {
    const outputs = [{ lang: 'chart', code: 'x: 1..3\nn', chunks: [{ stream: 'out' as const, text: 'no\n' }] }]
    expect(markdownToHtml('```chart\nx: 1..3\nn\n```\n', { outputs }).html).not.toContain('md-output')
    expect(markdownToHtml('```python\nprint(1)\n```\n').html).not.toContain('md-output')
  })
})

describe('a block’s output in an export, for any output', () => {
  const chunk = fc.record({ stream: fc.constantFrom('out' as const, 'err' as const, 'in' as const), text: fc.string() })
  const readBack = (html: string): string =>
    html
      .replace(/<[^>]*>/g, '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&')

  it('reads back as exactly what the block printed, in order', () => {
    fc.assert(
      fc.property(fc.array(chunk), (chunks) => {
        expect(readBack(outputHtml(chunks))).toBe(chunks.map((piece) => piece.text).join(''))
      })
    )
  })

  it('gives each output to one block at most, however many blocks ask', () => {
    const output = fc.record({ lang: fc.constantFrom('python', 'bash'), code: fc.constantFrom('a', 'b') })
    fc.assert(
      fc.property(fc.array(output), fc.array(output), (outputs, asked) => {
        const matched = outputsMatched(outputs.map((o, n) => ({ ...o, chunks: [{ stream: 'out', text: `#${n}#` }] })))
        const given = asked.map((block) => matched.take(block.lang, block.code)).join('').match(/#\d+#/g) ?? []
        expect(new Set(given).size).toBe(given.length)
        expect(given.length).toBeLessThanOrEqual(outputs.length)
      })
    )
  })
})
