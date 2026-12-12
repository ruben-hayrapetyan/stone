/**
 * HTML to markdown, as the Evernote importer and the web clipper use it. The first block is what it has always done;
 * the blocks after it name their decisions in PROGRESS.md.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

describe('html to markdown', () => {
  it('turns headings and paragraphs into blocks, and drops an empty heading', () => {
    expect(htmlToMarkdown('<h2>Title</h2><p>Text</p><h3> </h3><p>More</p>')).toBe('## Title\n\nText\n\nMore')
  })

  it('marks bold, italic and struck words, and drops empty marks', () => {
    expect(htmlToMarkdown('<p><b>B</b><strong></strong> <em>I</em><i> </i> <del>D</del><s></s></p>')).toBe(
      '**B** *I* ~~D~~'
    )
  })

  it('writes links and pictures, bare when a link’s text is its address, and drops a link with no text', () => {
    const links =
      '<a href="https://a.org">site</a> <a href="https://b.org">https://b.org</a> <a href="https://c.org"> </a>'
    const html = `<p>${links}</p><img src="p.png" alt="P"><img src="q.png">`
    expect(htmlToMarkdown(html)).toBe('[site](https://a.org) https://b.org\n\n![P](p.png)\n\n![](q.png)')
  })

  it('rewrites addresses when asked, telling a picture from a link', () => {
    const rewriteUrl = (url: string, kind: 'image' | 'link'): string => `${kind}:${url}`
    expect(htmlToMarkdown('<a href="a.html">A</a> <img src="b.png">', { rewriteUrl })).toBe(
      '[A](link:a.html)\n![](image:b.png)'
    )
  })

  it('writes rules, line breaks and quotes', () => {
    expect(htmlToMarkdown('<p>one<br>two</p><hr><blockquote><p>said\nthis</p></blockquote>')).toBe(
      'one\ntwo\n\n---\n\n> said\n> this'
    )
  })

  it('nests lists by indentation, and reads an item outside any list as one at the top', () => {
    const html = '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul><li>d</li>'
    expect(htmlToMarkdown(html)).toBe('- a\n  - b\n\n- c\n\n- d')
  })

  it('leaves out comments, scripts, styles, navigation and the head', () => {
    const html =
      '<head><title>T</title></head><!-- c --><script>x()</script><style>p{}</style><nav>menu</nav><p>Body</p>'
    expect(htmlToMarkdown(html)).toBe('Body')
  })

  it('reads Evernote’s checkboxes only when asked', () => {
    const html = '<div><en-todo checked="true"/>Done</div><div><en-todo/>Open</div>'
    expect(htmlToMarkdown(html, { evernoteTodos: true })).toBe('- [x] Done\n\n- [ ] Open')
    expect(htmlToMarkdown(html)).toBe('Done\n\nOpen')
  })

  it('decodes entities once, and tidies spaces and blank lines', () => {
    const entities = 'a&nbsp;b &#65;&#x42; &quot;q&quot; it&#39;s &apos;x&apos; AT&amp;amp;T &lt;tag&gt;'
    const html = `<p>${entities}   </p>\n\n\n\n<p>c</p>`
    expect(htmlToMarkdown(html)).toBe('a b AB "q" it\'s \'x\' AT&amp;T <tag>\n\nc')
  })

  it('writes a code span with a backtick in it between double backticks', () => {
    expect(htmlToMarkdown('<p><code>a`b</code></p>')).toBe('`` a`b ``')
  })
})

describe('code taken from HTML (decision 333)', () => {
  it('keeps the tags a sample shows', () => {
    expect(htmlToMarkdown('<pre><code>&lt;div class="a"&gt;hello&lt;/div&gt;</code></pre>')).toBe(
      '```\n<div class="a">hello</div>\n```'
    )
  })

  it('decodes its entities once', () => {
    expect(htmlToMarkdown('<pre>a &amp;lt; b &amp;&amp; c</pre>')).toBe('```\na &lt; b && c\n```')
  })

  it('keeps a tag in a code span as text, a line break or a link included', () => {
    expect(htmlToMarkdown('<p>Use <code>&lt;br&gt;</code> or <code>&lt;a href="x"&gt;y&lt;/a&gt;</code></p>')).toBe(
      'Use `<br>` or `<a href="x">y</a>`'
    )
  })

  it('keeps the language a highlighter names in a class', () => {
    expect(htmlToMarkdown('<pre><code class="language-python">print(1)</code></pre>')).toBe('```python\nprint(1)\n```')
    expect(htmlToMarkdown('<pre class="lang-js">x</pre>')).toBe('```js\nx\n```')
  })

  it('fences code holding backticks with more of them', () => {
    expect(htmlToMarkdown('<pre>a ``` b</pre>')).toBe('````\na ``` b\n````')
  })
})

describe('code taken from HTML, for any text (decision 333)', () => {
  it('comes back as written', () => {
    const encode = (text: string): string =>
      text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    const pieces = ['<div>', '</p>', '<br>', '&lt;', '&amp;', '```', '`', '**', 'x', ' ', '"', '<a href="y">']
    const part = fc.constantFrom(...pieces)
    const line = fc.array(part, { minLength: 1, maxLength: 12 }).map((parts) => `x${parts.join('')}x`)
    fc.assert(
      fc.property(line, (code) => {
        const markdown = htmlToMarkdown(`<pre><code>${encode(code)}</code></pre>`)
        const fence = markdown.slice(0, markdown.indexOf('\n'))
        expect(markdown).toBe(`${fence}\n${code}\n${fence}`)
      })
    )
  })
})

describe('an ordered list taken from HTML (decision 334)', () => {
  it('keeps its numbers', () => {
    expect(htmlToMarkdown('<ol><li>Preheat</li><li>Mix</li></ol>')).toBe('1. Preheat\n2. Mix')
  })

  it('counts from where it starts', () => {
    expect(htmlToMarkdown('<ol start="3"><li>c</li><li>d</li></ol>')).toBe('3. c\n4. d')
  })

  it('indents a list inside it past its numbers, so it reads as nested', () => {
    expect(htmlToMarkdown('<ol><li>A<ul><li>x</li></ul></li><li>B</li></ol>')).toBe('1. A\n   - x\n\n2. B')
    expect(htmlToMarkdown('<ol start="9"><li>i</li><li>j<ul><li>k</li></ul></li></ol>')).toBe('9. i\n10. j\n    - k')
  })

  it('numbers inside a bulleted list', () => {
    expect(htmlToMarkdown('<ul><li>a<ol><li>b</li><li>c</li></ol></li></ul>')).toBe('- a\n  1. b\n  2. c')
  })

  it('leaves a link tag alone', () => {
    expect(htmlToMarkdown('<p>a<link rel="x">b</p>')).toBe('ab')
  })
})

describe('an ordered list taken from HTML, for any number of items (decision 334)', () => {
  it('numbers them one by one from its start', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 30 }), fc.integer({ min: 0, max: 200 }), (count, start) => {
        const items = Array.from({ length: count }, (_, i) => `<li>item ${i}</li>`).join('')
        const expected = Array.from({ length: count }, (_, i) => `${start + i}. item ${i}`).join('\n')
        expect(htmlToMarkdown(`<ol start="${start}">${items}</ol>`)).toBe(expected)
      })
    )
  })
})
