/**
 * HTML to markdown, as the Evernote importer and the web clipper use it. The first block is what it has always done;
 * the blocks after it name their decisions in PROGRESS.md.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { parser as editorParser } from '@lezer/markdown'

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
    expect(htmlToMarkdown('<p>one<br>two</p><hr><blockquote><p>said<br>this</p></blockquote>')).toBe(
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
    // What the page shows as written, `&amp;` and `<tag>`, is escaped, or a reader would show `&` and hide the tag
    // (decision 507).
    expect(htmlToMarkdown(html)).toBe('a b AB "q" it\'s \'x\' AT\\&amp;T \\<tag>\n\nc')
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

describe('a table taken from HTML (decision 335)', () => {
  it('of words becomes a markdown table, its first row the header', () => {
    const table = '<table><tr><th>Name</th><th>Qty</th></tr><tr><td>Egg</td><td>2</td></tr></table>'
    const html = `<p>Before</p>${table}<p>After</p>`
    expect(htmlToMarkdown(html)).toBe('Before\n\n| Name | Qty |\n| --- | --- |\n| Egg | 2 |\n\nAfter')
  })

  it('keeps each cell on one line, with its marks, and a pipe in it escaped', () => {
    const head = '<tr><td><div>Item</div></td><td><div>Note</div></td></tr>'
    const cells = `${head}<tr><td><b>Tea</b></td><td>a | b<br>c</td></tr>`
    expect(htmlToMarkdown(`<table><tbody>${cells}</tbody></table>`)).toBe(
      '| Item | Note |\n| --- | --- |\n| **Tea** | a \\| b c |'
    )
  })

  it('fills a short row, and keeps its caption above it', () => {
    const html = '<table><caption>Prices</caption><tr><td>a</td><td>1</td></tr><tr><td>b</td></tr></table>'
    expect(htmlToMarkdown(html)).toBe('Prices\n\n| a | 1 |\n| --- | --- |\n| b |  |')
  })

  it('of one column, or holding blocks or a table, keeps its cells apart as paragraphs', () => {
    expect(htmlToMarkdown('<table><tr><td>Header</td></tr><tr><td>Body</td></tr></table>')).toBe('Header\n\nBody')
    expect(htmlToMarkdown('<table><tr><td><ul><li>x</li></ul></td><td>Side</td></tr></table>')).toBe('- x\n\nSide')
    const nested = '<table><tr><td><table><tr><td>a</td><td>b</td></tr></table></td><td>Side</td></tr></table>'
    expect(htmlToMarkdown(nested)).toBe('| a | b |\n| --- | --- |\n\nSide')
  })
})

describe('a table taken from HTML, for any words (decision 335)', () => {
  it('keeps every cell in its place', () => {
    const word = fc.stringMatching(/^[a-z]{1,6}$/)
    const grid = fc.integer({ min: 2, max: 4 }).chain((width) =>
      fc.array(fc.array(word, { minLength: width, maxLength: width }), { minLength: 1, maxLength: 5 })
    )
    fc.assert(
      fc.property(grid, (rows) => {
        const tr = (row: string[]): string => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`
        const html = `<table>${rows.map(tr).join('')}</table>`
        const lines = htmlToMarkdown(html).split('\n')
        expect(lines[1]).toBe(`| ${rows[0].map(() => '---').join(' | ')} |`)
        expect([lines[0], ...lines.slice(2)]).toEqual(rows.map((row) => `| ${row.join(' | ')} |`))
      })
    )
  })
})

describe('an Evernote code block (decision 336)', () => {
  const block = (style: string, lines: string): string => `<div style="font-family: Monaco;${style}">${lines}</div>`

  it('becomes fenced code, a line for each of its lines', () => {
    const lines = '<div># the answer</div><div>def answer():</div><div>&nbsp;&nbsp;&nbsp;&nbsp;return *42*</div>'
    expect(htmlToMarkdown(`<p>Code:</p>${block('-en-codeblock:true;', lines)}<p>After</p>`)).toBe(
      'Code:\n\n```\n# the answer\ndef answer():\n    return *42*\n```\n\nAfter'
    )
  })

  it('keeps a blank line, written as a break', () => {
    expect(htmlToMarkdown(block('--en-codeblock: true', '<div>a</div><div><br/></div><div>b</div>'))).toBe(
      '```\na\n\nb\n```'
    )
  })

  it('is told by its style, so a plain block of lines stays paragraphs', () => {
    expect(htmlToMarkdown(block('color: red', '<div>a</div><div>b</div>'))).toBe('a\n\nb')
  })
})

describe('an Evernote code block, for any lines (decision 336)', () => {
  it('comes back line for line', () => {
    const encode = (text: string): string => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const pieces = ['#', '*', '-', '1.', '<b>', '&', 'x', 'if', '(', ')', ':', '=']
    const line = fc.array(fc.constantFrom(...pieces), { minLength: 1, maxLength: 6 }).map((parts) => parts.join(' '))
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 6 }), (lines) => {
        const divs = lines.map((text) => `<div>${encode(text)}</div>`).join('')
        const html = `<div style="-en-codeblock:true">${divs}</div>`
        expect(htmlToMarkdown(html)).toBe(`\`\`\`\n${lines.join('\n')}\n\`\`\``)
      })
    )
  })
})

describe('a quote taken from HTML (decision 337)', () => {
  it('keeps its paragraphs apart, a quoted blank line between them', () => {
    expect(htmlToMarkdown('<blockquote><p>One.</p>\n<p>Two.</p></blockquote>')).toBe('> One.\n>\n> Two.')
  })

  it('keeps a list in it', () => {
    expect(htmlToMarkdown('<blockquote><p>Steps:</p><ol><li>a</li><li>b</li></ol></blockquote>')).toBe(
      '> Steps:\n>\n> 1. a\n> 2. b'
    )
  })

  it('keeps a list’s own count apart from one around it, the quote in its item (decision 360)', () => {
    const html = '<ol><li>x</li><li><blockquote><ol><li>q</li></ol></blockquote></li><li>y</li></ol>'
    expect(htmlToMarkdown(html)).toBe('1. x\n2. > 1. q\n\n3. y')
  })
})

describe('a quote taken from HTML, for any paragraphs (decision 337)', () => {
  it('quotes each of them on its own line', () => {
    const paragraph = fc.stringMatching(/^[A-Za-z][a-z ]{0,20}[a-z.]$/)
    fc.assert(
      fc.property(fc.array(paragraph, { minLength: 1, maxLength: 5 }), (paragraphs) => {
        const html = `<blockquote>${paragraphs.map((text) => `<p>${text}</p>`).join('')}</blockquote>`
        // A run of spaces reads as one, as a browser shows it (decision 338).
        expect(htmlToMarkdown(html)).toBe(paragraphs.map((text) => `> ${text.replace(/ +/g, ' ')}`).join('\n>\n'))
      })
    )
  })
})

describe('the spaces of HTML’s source (decision 338)', () => {
  it('leave an indented list a list, not code', () => {
    const page = '<div>\n    <ul>\n      <li>One</li>\n      <li>Two</li>\n    </ul>\n  </div>'
    expect(htmlToMarkdown(page)).toBe('- One\n- Two')
    expect(htmlToMarkdown('<ul>\n  <li>a\n    <ul>\n      <li>b</li>\n    </ul>\n  </li>\n</ul>')).toBe('- a\n  - b')
  })

  it('make one space in a sentence, as a browser shows it', () => {
    expect(htmlToMarkdown('<p>\n      Text here\n      and   more\n    </p>')).toBe('Text here and more')
    expect(htmlToMarkdown('<p>Hello\n  <b>world</b> !</p>')).toBe('Hello **world** !')
  })

  it('stay as written in code, and a no-break space stays', () => {
    expect(htmlToMarkdown('<pre>a\n\n    b</pre>')).toBe('```\na\n\n    b\n```')
    expect(htmlToMarkdown('<p>a  b</p>')).toBe('a  b')
  })

  it('are read in time on a page of `<pre>` left open', () => {
    const started = performance.now()
    htmlToMarkdown('<pre>'.repeat(60_000))
    expect(performance.now() - started).toBeLessThan(1000)
  })

  it('leave a list nested in a quote nested', () => {
    expect(htmlToMarkdown('<blockquote>\n  <ul>\n    <li>a<ul><li>b</li></ul></li>\n  </ul>\n</blockquote>')).toBe(
      '> - a\n>   - b'
    )
  })
})

describe('the spaces of HTML’s source, for any runs of them (decision 338)', () => {
  it('make one space between words', () => {
    const gap = fc.stringMatching(/^[ \t\n\r]{1,6}$/)
    const word = fc.stringMatching(/^[a-z]{1,8}$/)
    fc.assert(
      fc.property(fc.array(fc.tuple(gap, word), { minLength: 1, maxLength: 6 }), gap, (pairs, end) => {
        const html = `<p>${pairs.map(([space, text]) => space + text).join('')}${end}</p>`
        expect(htmlToMarkdown(html)).toBe(pairs.map(([, text]) => text).join(' '))
      })
    )
  })
})

describe('Evernote’s encrypted text (decision 343)', () => {
  const crypt = (attributes: string, cipher: string): string => `<en-crypt ${attributes}>${cipher}</en-crypt>`

  it('comes as a callout that says so, with its hint, and its cipher kept', () => {
    const block = crypt('hint="my dog" cipher="AES" length="128"', 'RU5DMHVS+DvbI4/aU5qE1Tt0x8kQ==')
    const html = `<div>Before</div><div>${block}</div><div>After</div>`
    expect(htmlToMarkdown(html)).toBe(
      'Before\n\n> [!warning] Encrypted in Evernote, hint: my dog\n>\n> `RU5DMHVS+DvbI4/aU5qE1Tt0x8kQ==`\n\nAfter'
    )
  })

  it('says only what it is when it has no hint', () => {
    expect(htmlToMarkdown(crypt('cipher="RC2"', 'abc='))).toBe('> [!warning] Encrypted in Evernote\n>\n> `abc=`')
  })

  it('leaves a table that holds it as paragraphs, as a table that holds any block', () => {
    const html = `<table><tr><td>Bank</td><td>${crypt('', 'abc=')}</td></tr></table>`
    expect(htmlToMarkdown(html)).toBe('Bank\n\n> [!warning] Encrypted in Evernote\n>\n> `abc=`')
  })
})

describe('Evernote’s encrypted text, for any cipher (decision 343)', () => {
  it('keeps the cipher whole', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 1, maxLength: 48 }), (bytes) => {
        const cipher = Buffer.from(bytes).toString('base64')
        expect(htmlToMarkdown(`<en-crypt hint="h">${cipher}</en-crypt>`).split('\n').at(-1)).toBe(`> \`${cipher}\``)
      })
    )
  })
})

describe('the words beside bold, italics, strikes and links taken from HTML (decision 352)', () => {
  it('keep the spaces that stood at their edges, outside the marks', () => {
    expect(htmlToMarkdown('<p><b>Note: </b>text</p>')).toBe('**Note:** text')
    expect(htmlToMarkdown('<p>was<s> old </s>now</p>')).toBe('was ~~old~~ now')
    expect(htmlToMarkdown('<p>see<a href="/x"> this </a>now</p>')).toBe('see [this](/x) now')
  })

  it('keep one space where a space stood both inside and beside them', () => {
    expect(htmlToMarkdown('<p>and <em> this</em>one</p>')).toBe('and *this*one')
    expect(htmlToMarkdown('<p><strong> First</strong> word</p>')).toBe('**First** word')
  })

  it('keep the space of one that holds nothing else', () => {
    expect(htmlToMarkdown('<p>word<b> </b>word</p>')).toBe('word word')
  })

  it('go when they hold only an element with nothing in it', () => {
    const empty = ['b', 'em', 's', 'mark'].map((tag) => `<${tag}><span></span></${tag}>`).join('') +
      '<a href="/x"><span></span></a>'
    expect(htmlToMarkdown(`<p>a${empty}b</p>`)).toBe('ab')
  })
})

describe('the words beside bold, italics and strikes, for any words and spaces (decision 352)', () => {
  it('read as a browser shows them, once the marks are taken away', () => {
    const piece = fc.record({
      text: fc.constantFrom('a', 'bc', ' ', ' d ', 'e ', ' f'),
      tag: fc.constantFrom('', 'b', 'em', 's')
    })
    fc.assert(
      fc.property(fc.array(piece, { minLength: 1, maxLength: 8 }), (pieces) => {
        const html = pieces.map(({ text, tag }) => (tag ? `<${tag}>${text}</${tag}>` : text)).join('')
        const shown = html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
        // A mark between two words with no space is written as a tag (third audit, import 14).
        expect(htmlToMarkdown(`<p>${html}</p>`).replace(/<\/?[bis]>|[*~]/g, '')).toBe(shown)
      })
    )
  })
})

describe('an address with spaces taken from HTML (decision 353)', () => {
  it('is written with its spaces encoded, so markdown reads it as one address', () => {
    expect(htmlToMarkdown('<p><img src="My Photo.png" alt="Me"></p>')).toBe('![Me](My%20Photo.png)')
    const link = htmlToMarkdown('<p>See <a href="notes/Read me.html">this</a>.</p>')
    expect(link).toBe('See [this](notes/Read%20me.html).')
  })

  it('keeps each space of its name as it is, two together, or the narrow one a Mac writes in a screenshot’s', () => {
    expect(htmlToMarkdown('<p><img src="A  b.png"></p>')).toBe('![](A%20%20b.png)')
    expect(htmlToMarkdown('<p><img src="Shot 10.00\u202fAM.png"></p>')).toBe('![](Shot%2010.00%E2%80%AFAM.png)')
  })

  it('loses the spaces before and after it, as a browser does', () => {
    expect(htmlToMarkdown('<p><a href=" /a/b ">x</a></p>')).toBe('[x](/a/b)')
  })

  it('is written bare, encoded, when it is its own text', () => {
    expect(htmlToMarkdown('<p><a href="https://x.org/a b">https://x.org/a b</a></p>')).toBe('https://x.org/a%20b')
  })
})

describe('an address with spaces, for any name (decision 353)', () => {
  it('is one address that names the file', () => {
    const name = fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9 ]{0,12}[A-Za-z0-9]$/)
    fc.assert(
      fc.property(name, (file) => {
        const address = /^!\[\]\(([^)\s]+)\)$/.exec(htmlToMarkdown(`<img src="${file}.png">`))?.[1]
        expect(address && decodeURIComponent(address)).toBe(`${file}.png`)
      })
    )
  })
})

describe('square brackets in a link’s text or a picture’s description taken from HTML (decision 354)', () => {
  it('are escaped, so a citation is no link to a note', () => {
    // Its superscript is kept since decision 372.
    expect(htmlToMarkdown('<p>Rome<sup><a href="#cite_note-1">[1]</a></sup> was</p>')).toBe(
      'Rome<sup>[\\[1\\]](#cite_note-1)</sup> was'
    )
    expect(htmlToMarkdown('<p><img src="f.png" alt="Figure [2]"></p>')).toBe('![Figure \\[2\\]](f.png)')
  })
})

describe('square brackets in a link’s text, for any text (decision 354)', () => {
  it('never make a link to a note', () => {
    const text = fc.array(fc.constantFrom('[', ']', '[[', ']]', '1', 'a', ' '), { minLength: 1, maxLength: 8 })
    fc.assert(
      fc.property(text, (pieces) => {
        const markdown = htmlToMarkdown(`<p><a href="/x">${pieces.join('')}</a></p>`)
        expect(markdown).not.toMatch(/(?<!\\)\[\[/)
      })
    )
  })
})

describe('an Evernote checklist (decision 357)', () => {
  const todos = { evernoteTodos: true }

  it('comes in as tasks, each done or open, as Evernote 10 writes it', () => {
    const done = '<li style="--en-checked:true;"><div>Pack</div></li>'
    const open = '<li style="--en-checked:false;"><div>Book</div></li>'
    expect(htmlToMarkdown(`<ul style="--en-todo:true;">${done}${open}</ul>`, todos)).toBe('- [x] Pack\n\n- [ ] Book')
  })

  it('is a list of tasks when a to-do starts each bullet, as older notes write it', () => {
    const items = '<li><en-todo checked="false"/>Pack</li><li><en-todo checked="true"></en-todo>Book</li>'
    expect(htmlToMarkdown(`<ul>${items}</ul>`, todos)).toBe('- [ ] Pack\n- [x] Book')
    expect(htmlToMarkdown('<ul><li><div><en-todo checked="true"/>Book</div></li></ul>', todos)).toBe('- [x] Book')
  })

  it('keeps a list nested under a task nested, and a to-do later in a bullet where it was', () => {
    const trip = '<ul><li style="--en-checked:false;">Trip<ul><li>tent</li></ul></li></ul>'
    expect(htmlToMarkdown(trip, todos)).toBe('- [ ] Trip\n  - tent')
    expect(htmlToMarkdown('<ul><li>Pack <en-todo/>soon</li></ul>', todos)).toBe('- Pack - [ ] soon')
  })
})

describe('an Evernote checklist, for any items (decision 357)', () => {
  it('has a task for each item, in order, done where it was checked', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 6 }), (checked) => {
        const items = checked.map((done, i) => `<li style="--en-checked:${done};"><div>item${i}</div></li>`)
        const markdown = htmlToMarkdown(`<ul style="--en-todo:true;">${items.join('')}</ul>`, { evernoteTodos: true })
        const tasks = [...markdown.matchAll(/^- \[([ x])\] item(\d+)$/gm)]
        expect(tasks.map((task) => task[1] === 'x')).toEqual(checked)
        expect(tasks.map((task) => Number(task[2]))).toEqual(checked.map((_done, i) => i))
      })
    )
  })
})

describe('the words of blocks side by side taken from HTML (decision 358)', () => {
  it('stand apart when a block follows text, as Evernote writes a note’s first line before its others', () => {
    expect(htmlToMarkdown('<en-note>First line<div>Second line</div></en-note>')).toBe('First line\n\nSecond line')
    expect(htmlToMarkdown('<span>One</span><p>Two</p>')).toBe('One\n\nTwo')
    expect(htmlToMarkdown('<p>One</p>Two<br><div>Three</div>')).toBe('One\n\nTwo\nThree')
  })

  it('stand apart around a caption, a header, an address, a disclosure and a list of terms', () => {
    const figure = '<figure><img src="a.png"><figcaption>Caption</figcaption></figure><p>Next</p>'
    expect(htmlToMarkdown(figure)).toBe('![](a.png)\nCaption\n\nNext')
    expect(htmlToMarkdown('<header>Title</header><main>Body</main>')).toBe('Title\n\nBody')
    expect(htmlToMarkdown('<address>1 Main St</address><p>Next</p>')).toBe('1 Main St\n\nNext')
    const details = '<details><summary>More</summary><p>Hidden</p></details><p>After</p>'
    expect(htmlToMarkdown(details)).toBe('More\n\nHidden\n\nAfter')
    expect(htmlToMarkdown('<dl><dt>Term</dt><dd>Meaning</dd></dl>')).toBe('Term\n\nMeaning')
    expect(htmlToMarkdown('<table><caption>Cap</caption><tr><td>a</td></tr></table>')).toBe('Cap\n\na')
    const rows = '<tr><th>Item</th><th>Cost</th></tr><tr><td>Tea</td><td>2</td></tr>'
    expect(htmlToMarkdown(`<table><caption>Prices</caption>${rows}</table>`)).toBe(
      'Prices\n\n| Item | Cost |\n| --- | --- |\n| Tea | 2 |'
    )
  })

  it('leave a list item’s text beside its marker, and stand apart in a quote', () => {
    expect(htmlToMarkdown('<ul><li><div>a</div></li><li><p>b</p></li></ul>')).toBe('- a\n\n- b')
    expect(htmlToMarkdown('<ol><li><div>Pack</div></li></ol>')).toBe('1. Pack')
    expect(htmlToMarkdown('<blockquote>One<p>Two</p></blockquote>')).toBe('> One\n>\n> Two')
  })
})

describe('the words of blocks side by side, for any blocks (decision 358)', () => {
  const tags = ['p', 'div', 'section', 'header', 'details', 'summary', 'dt', 'dd', 'figcaption', 'address', null]

  it('are each a word of their own, in order', () => {
    const blocks = fc.array(fc.constantFrom(...tags), { minLength: 1, maxLength: 8 })
    fc.assert(
      fc.property(blocks, (wrapping) => {
        const words = wrapping.map((_tag, i) => `w${i}`)
        const html = wrapping.map((tag, i) => (tag ? `<${tag}>${words[i]}</${tag}>` : `${words[i]} `)).join('')
        expect(htmlToMarkdown(html).split(/\s+/)).toEqual(words)
      })
    )
  })
})

describe('a link holding a picture or code, taken from HTML (decision 359)', () => {
  it('holds the picture, as a thumbnail links to its full size', () => {
    const thumbnail = '<p><a href="https://x.org/big.png"><img src="small.png" alt="Beach"></a></p>'
    expect(htmlToMarkdown(thumbnail)).toBe('[![Beach](small.png)](https://x.org/big.png)')
    const figure = '<p><a href="/f"><img src="f.png" alt="Figure [2]"> and [more]</a></p>'
    expect(htmlToMarkdown(figure)).toBe('[![Figure \\[2\\]](f.png)\n and \\[more\\]](/f)')
  })

  it('shows its code as written, brackets and all', () => {
    expect(htmlToMarkdown('<p><a href="/docs"><code>arr[0]</code></a></p>')).toBe('[`arr[0]`](/docs)')
    expect(htmlToMarkdown('<p><a href="/d"><code>a`[b]</code> [c]</a></p>')).toBe('[`` a`[b] `` \\[c\\]](/d)')
  })
})

describe('a linked picture, for any description (decision 359)', () => {
  it('is a picture inside the link once Stone shows the note', () => {
    const description = fc.array(fc.constantFrom('a', ' ', '[', ']', '[1]', 'b c'), { maxLength: 6 })
    fc.assert(
      fc.property(description, (pieces) => {
        const html = `<p><a href="/big"><img src="s.png" alt="${pieces.join('')}"></a></p>`
        const shown = markdownToHtml(htmlToMarkdown(html)).html
        expect(shown).toMatch(/<a href="\/big"><img [^>]*src="s\.png"[^>]*><\/a>/)
      })
    )
  })
})

describe('a list item’s later blocks taken from HTML (decision 360)', () => {
  it('stay in the item, set past its marker', () => {
    expect(htmlToMarkdown('<ul><li><p>Pack</p><p>The tent first.</p></li><li>Go</li></ul>')).toBe(
      '- Pack\n\n  The tent first.\n\n- Go'
    )
    expect(htmlToMarkdown('<ul><li>Trip<div>notes</div><ul><li>tent</li></ul></li></ul>')).toBe(
      '- Trip\n\n  notes\n\n  - tent'
    )
  })

  it('keep a step’s code in the step, numbered on', () => {
    const steps = '<ol><li><p>Install</p><pre>npm i</pre></li><li><p>Run</p></li></ol>'
    expect(htmlToMarkdown(steps)).toBe('1. Install\n\n   ```\n   npm i\n   ```\n\n2. Run')
  })

  it('start on the marker when the item opens with one: a picture, a heading or code', () => {
    expect(htmlToMarkdown('<ul><li><img src="a.png"></li></ul>')).toBe('- ![](a.png)')
    expect(htmlToMarkdown('<ul><li><h3>Day one</h3>Walk</li></ul>')).toBe('- ### Day one\n\n  Walk')
    expect(htmlToMarkdown('<ul><li><pre>x</pre></li></ul>')).toBe('- ```\n  x\n  ```')
  })

  it('end where the next item begins when an item is left open, as old pages leave them', () => {
    expect(htmlToMarkdown('<ul><li>a<li>b</ul>')).toBe('- a\n- b')
    expect(htmlToMarkdown('<li>stray')).toBe('- stray')
  })

  it('end with the item, the words after the list standing apart', () => {
    expect(htmlToMarkdown('<ul><li>a<br>b</li></ul><p>After</p>')).toBe('- a\n  b\n\nAfter')
    expect(htmlToMarkdown('<ul><li>Trip<ul><li>tent</li></ul>more</li></ul>')).toBe('- Trip\n  - tent\n\n  more')
  })
})

describe('a list item’s later blocks, for any blocks (decision 360)', () => {
  it('are each in the item as the editor reads the note, and the words after the list are not', () => {
    const block = fc.constantFrom('<p>w</p>', '<div>w</div>', 'w<br>', '<pre>w</pre>', '<h3>w</h3>')
    fc.assert(
      fc.property(fc.array(block, { minLength: 1, maxLength: 4 }), (blocks) => {
        const markdown = htmlToMarkdown(`<ul><li><p>first</p>${blocks.join('')}</li></ul><p>after</p>`)
        let item = { from: 0, to: 0 }
        editorParser.parse(markdown).iterate({
          enter: (node) => {
            if (node.name === 'ListItem' && item.to === 0) item = { from: node.from, to: node.to }
          }
        })
        expect(markdown.slice(item.from, item.to).match(/\bw\b/g)?.length).toBe(blocks.length)
        expect(markdown.indexOf('after')).toBeGreaterThanOrEqual(item.to)
      })
    )
  })
})

describe('a highlight taken from HTML (decision 361)', () => {
  it('is a highlight, from a page’s mark', () => {
    expect(htmlToMarkdown('<p>Read <mark>this part</mark> first</p>')).toBe('Read ==this part== first')
  })

  it('is a highlight, as Evernote 10 and older notes write one', () => {
    const style = '--en-highlight:yellow;background-color: rgb(255, 239, 158);'
    expect(htmlToMarkdown(`<div>Keep <span style="${style}">the receipt</span>.</div>`)).toBe('Keep ==the receipt==.')
    const older = '<div><span style="background-color: rgb(255, 250, 165); -evernote-highlight:true;">old</span></div>'
    expect(htmlToMarkdown(older)).toBe('==old==')
  })

  it('keeps its spaces outside, holds a bold word, and goes when it holds nothing', () => {
    expect(htmlToMarkdown('<p>a<mark> b </mark>c</p>')).toBe('a ==b== c')
    expect(htmlToMarkdown('<p><mark><b>x</b> y</mark></p>')).toBe('==**x** y==')
    expect(htmlToMarkdown('<p>a <mark></mark> b</p>')).toBe('a b')
    expect(htmlToMarkdown('<p>a <mark><img src="p.png"></mark> b</p>')).toBe('a ==![](p.png)== b')
  })

  it('is not a span of any other colour', () => {
    expect(htmlToMarkdown('<p><span style="color:red">red</span> text</p>')).toBe('red text')
  })
})

describe('a highlight, for any words (decision 361)', () => {
  it('is a highlight once Stone shows the note', () => {
    const word = fc.stringMatching(/^[A-Za-z]{1,6}(?: [A-Za-z]{1,6}){0,2}$/)
    fc.assert(
      fc.property(word, (words) => {
        const html = `<p>See <span style="--en-highlight:green;">${words}</span> here</p>`
        expect(markdownToHtml(htmlToMarkdown(html)).html).toContain(`<mark>${words}</mark>`)
      })
    )
  })
})

describe('a picture that loads late, taken from HTML (decision 362)', () => {
  it('is the picture its page loads later, not the placeholder shown till then', () => {
    const placeholder = 'data:image/gif;base64,R0lGODlhAQABAAAAACw='
    expect(htmlToMarkdown(`<img src="${placeholder}" data-src="/photos/beach.jpg" alt="Beach">`)).toBe(
      '![Beach](/photos/beach.jpg)'
    )
    expect(htmlToMarkdown('<img src="/blank.gif" data-lazy-src="/a.jpg">')).toBe('![](/a.jpg)')
    expect(htmlToMarkdown('<img data-original="/b.jpg" src="/blank.gif">')).toBe('![](/b.jpg)')
  })

  it('is the first of its sizes when it is given only a set of them', () => {
    expect(htmlToMarkdown('<img srcset="/s.jpg 1x, /l.jpg 2x" alt="x">')).toBe('![x](/s.jpg)')
    expect(htmlToMarkdown('<img data-srcset=" /m.jpg 300w, /w.jpg 600w">')).toBe('![](/m.jpg)')
  })

  it('reads each attribute by its whole name, and goes when it has no address', () => {
    expect(htmlToMarkdown('<img data-caption="c" src="a.png" data-srcset="">')).toBe('![](a.png)')
    expect(htmlToMarkdown('<p>a<img alt="x">b</p>')).toBe('ab')
  })
})

describe('a picture that loads late, for any order of its attributes (decision 362)', () => {
  it('is the picture its page loads later', () => {
    const attributes = ['src="/blank.gif"', 'data-src="/real.jpg"', 'alt="r"', 'srcset="/s.jpg 1x"', 'class="lazy"']
    fc.assert(
      fc.property(fc.shuffledSubarray(attributes, { minLength: attributes.length }), (order) => {
        expect(htmlToMarkdown(`<img ${order.join(' ')}>`)).toBe('![r](/real.jpg)')
      })
    )
  })
})

describe('a line indented with no-break spaces (third audit, import 13)', () => {
  const nbsp = '\u00a0'.repeat(4)

  it('stays a paragraph, its indent kept as no-break spaces, which markdown reads as no indent', () => {
    const html =
      '<p>Before.</p><p>&nbsp;&nbsp;&nbsp;&nbsp;Indented with <b>bold</b> and ' +
      '<a href="https://example.com/x">a link</a>.</p>'
    const markdown = htmlToMarkdown(html)
    expect(markdown).toBe(`Before.\n\n${nbsp}Indented with **bold** and [a link](https://example.com/x).`)
    const blocks: string[] = []
    editorParser.parse(markdown).iterate({ enter: (node) => void blocks.push(node.name) })
    expect(blocks).toContain('StrongEmphasis')
    expect(blocks).not.toContain('CodeBlock')
    expect(htmlToMarkdown('<div>Zero</div><div>&#160;&#xA0;&nbsp;&nbsp;One</div>')).toBe(`Zero\n\n${nbsp}One`)
  })

  it('stays a paragraph in a quote', () => {
    expect(htmlToMarkdown('<blockquote><p>&nbsp;&nbsp;&nbsp;&nbsp;Quoted</p></blockquote>')).toBe(`> ${nbsp}Quoted`)
  })

  it('keeps plain spaces in code, and a no-break space within a line is a plain one', () => {
    expect(htmlToMarkdown('<pre>&nbsp;&nbsp;&nbsp;&nbsp;x = 1</pre>')).toBe('```\n    x = 1\n```')
    const tildes = '<pre>~~~\n&nbsp;&nbsp;&nbsp;&nbsp;y = 2</pre><p>Then.</p>'
    expect(htmlToMarkdown(tildes)).toBe('```\n~~~\n    y = 2\n```\n\nThen.')
    expect(htmlToMarkdown('<p>a&nbsp;b</p>')).toBe('a b')
  })
})
