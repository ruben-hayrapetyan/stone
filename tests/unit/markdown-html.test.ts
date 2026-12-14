import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { escapeHtml, markdownToHtml, stripFrontmatter } from '../../src/shared/markdown-html'

/**
 * The exporter's markdown to HTML, for print and HTML export (PROGRESS.md decision 231). It escaped a link's address,
 * a wikilink's label and an inline picture's path twice, so `&` reached the page as `&amp;`; it lost a code span
 * written with two backticks, read `2 * 3 * 4` as emphasis, labelled `[[#Heading]]` " › Heading", and printed an
 * inline footnote holding code as "undefined". It printed the block ids the editor hides, and an empty task's
 * brackets (232).
 */

const body = (markdown: string): string => markdownToHtml(markdown).html.replace(/\n/g, '')

describe('inline markup, escaped once', () => {
  it('keeps an ampersand in a link’s address, a wikilink’s label and a picture’s path', () => {
    expect(body('[x](https://a.com/?a=1&b=2)')).toBe('<p><a href="https://a.com/?a=1&amp;b=2">x</a></p>')
    expect(body('[[Note|Tom & Jerry]]')).toBe('<p><span class="wikilink">Tom &amp; Jerry</span></p>')
    expect(body('see ![pic & more](a&b.png) here')).toBe('<p>see <img alt="pic &amp; more" src="a&amp;b.png" /> here</p>')
    expect(body('see ![[a&b.png|Tom & Jerry]] here')).toBe('<p>see <img alt="Tom &amp; Jerry" src="a&amp;b.png" /> here</p>')
  })

  it('labels a link to a heading in the same note with the heading', () => {
    expect(body('[[#Heading]] and [[Note#Part]]')).toBe('<p><span class="wikilink">Heading</span> and <span class="wikilink">Note › Part</span></p>')
  })
})

describe('code spans', () => {
  it('closes a span on as many backticks as opened it, and drops one space of padding', () => {
    expect(body('``a ` b`` and `c`')).toBe('<p><code>a ` b</code> and <code>c</code></p>')
    expect(body('`` `x` ``')).toBe('<p><code>`x`</code></p>')
    expect(body('`  `')).toBe('<p><code>  </code></p>')
  })

  it('is not closed by a longer run, which is part of the code (decision 244)', () => {
    expect(body('` a ``` b ` and **c**')).toBe('<p><code>a ``` b</code> and <strong>c</strong></p>')
  })
})

describe('emphasis', () => {
  it('reads stars and underscores as emphasis only when they hug the words', () => {
    expect(body('**bold**, *em*, _u_ and a*b*c')).toBe('<p><strong>bold</strong>, <em>em</em>, <em>u</em> and a<em>b</em>c</p>')
    expect(body('2 * 3 * 4, ** x ** and _ y _')).toBe('<p>2 * 3 * 4, ** x ** and _ y _</p>')
  })
})

describe('inline footnotes', () => {
  it('keeps a note’s code and ampersands for the foot of the document', () => {
    expect(markdownToHtml('Text^[see `x` & y] end').html).toContain('<li class="md-note" id="fn-1">see <code>x</code> &amp; y <a')
  })
})

describe('escaping and frontmatter', () => {
  it('escapes the characters HTML reads, and drops a leading frontmatter block', () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;')
    expect(stripFrontmatter('---\r\ntitle: x\r\n---\r\nBody')).toBe('Body')
    expect(stripFrontmatter('Body\n---\nx\n---')).toBe('Body\n---\nx\n---')
  })
})

describe('more inline markup', () => {
  it('reads maths, comments, strikes, highlights, colours and tags the editor writes', () => {
    expect(body('$x_1$ and \\$5, %%hidden%%~~gone~~ ==lit== <U>u</U> <sup>2</sup> <sub>i</sub>')).toBe(
      '<p><span class="md-math" data-tex="x_1">x_1</span> and $5, <del>gone</del> <mark>lit</mark> <u>u</u> <sup>2</sup> <sub>i</sub></p>'
    )
    expect(body('<span style="color: #E05252">red</span> <mark style="background:#f5d13b40;">wash</mark>')).toBe(
      '<p><span style="color: #e05252">red</span> <mark style="background: #f5d13b40">wash</mark></p>'
    )
    expect(body('<span style="color: red">x</span>')).toBe('<p>&lt;span style=&quot;color: red&quot;&gt;x&lt;/span&gt;</p>')
    // Where `**` can't open or close, an import writes the tag (third audit, import 14).
    expect(body('guide<b>(important)</b>first, a<I>(b)</I>c, d<s>"e"</s>f')).toBe(
      '<p>guide<b>(important)</b>first, a<i>(b)</i>c, d<s>&quot;e&quot;</s>f</p>'
    )
    expect(body('<mark style="background: url(x)">y</mark>')).toBe('<p>&lt;mark style=&quot;background: url(x)&quot;&gt;y&lt;/mark&gt;</p>')
  })

  it('links a bare address, leaving the full stop after it', () => {
    expect(body('See https://a.com/x. Or (https://b.com) or https://.')).toBe(
      '<p>See <a href="https://a.com/x">https://a.com/x</a>. Or (<a href="https://b.com">https://b.com</a>) or https://.</p>'
    )
  })

  it('links a label, its title aside, and shows a note embedded mid-sentence as a link to it', () => {
    expect(body('[the *plan*](Plan.md "the plan") and ![[Plan|our plan]] and [[Plan]]')).toBe(
      '<p><a href="Plan.md">the <em>plan</em></a> and <span class="wikilink">our plan</span> and <span class="wikilink">Plan</span></p>'
    )
    expect(body('see ![a](b.png "big") here')).toBe('<p>see <img alt="a" src="b.png" /> here</p>')
  })
})

describe('embedded files', () => {
  const url = ({ path }: { path: string }): string => `stone-file://vault/${path}`

  it('draws a picture, with its size, as a figure on its own line', () => {
    expect(body('![[shot.png|Caption|300x200]]')).toBe('<figure class="md-figure"><img alt="Caption" src="shot.png" width="300" height="200" /></figure>')
    expect(markdownToHtml('![[shot.png]]', { resolveUrl: url }).html).toContain('src="stone-file://vault/Attachments/shot.png"')
    expect(markdownToHtml('![a](img/b%20c.png)', { resolveUrl: url, attachmentsFolder: 'Files' }).html).toContain('src="stone-file://vault/img/b c.png"')
    expect(markdownToHtml('![a](https://x.com/a.png)', { resolveUrl: url }).html).toContain('src="https://x.com/a.png"')
  })

  it('says which picture is named alone, for print to look for anywhere in the vault (decision 370)', () => {
    const asked: [string, boolean][] = []
    const note = '![[shot.png]]\n\n![[img/a.png]]\n\n![b](b.png)\n'
    markdownToHtml(note, { resolveUrl: ({ path, byName }) => (asked.push([path, byName]), path) })
    expect(asked).toEqual([['Attachments/shot.png', true], ['img/a.png', false], ['Attachments/b.png', true]])
  })

  it('plays a video or a sound, shows a document’s page, and links anything else', () => {
    expect(body('![[clip.mp4]] ![[song.mp3]]')).toBe('<p><video class="md-media" controls src="clip.mp4"></video> <audio class="md-media" controls src="song.mp3"></audio></p>')
    expect(body('![[Report.pdf#page=3]]')).toBe('<figure class="md-pdf" data-pdf="Report.pdf" data-page="3"><figcaption><a href="Report.pdf">Report.pdf</a></figcaption></figure>')
    expect(body('see ![[Report.pdf]] and ![[data.csv]]')).toBe('<p>see <a class="md-file" href="Report.pdf">Report.pdf</a> and <a class="md-file" href="data.csv">data.csv</a></p>')
  })
})

describe('embedded notes', () => {
  const embeds = { Plan: '# Plan\nIntro\n## Risks\nWeather ^w', Loop: '![[Loop]]\nmore' }

  it('prints the note, or the section it names, under its name', () => {
    expect(markdownToHtml('![[Plan#Risks]]', { embeds }).html).toBe(
      '<section class="md-embed"><p class="md-embed__from">Plan › Risks</p><h2 id="risks">Risks</h2>\n<p>Weather</p></section>'
    )
    expect(markdownToHtml('![[Plan#Nowhere]]', { embeds }).html).toContain('<p>No such section.</p>')
  })

  it('stops an embed that embeds itself, and shows one it cannot find as a link', () => {
    expect(markdownToHtml('![[Loop]]', { embeds }).html.match(/md-embed"/g)).toHaveLength(3)
    expect(body('![[Elsewhere]]')).toBe('<p><span class="wikilink">Elsewhere</span></p>')
  })

  it('prints a part of the note being printed for an embed that names no note (decision 256)', () => {
    expect(body('Intro\n\n![[#Far]]\n\n## Far\n\nHere.')).toContain(
      '<p>Intro</p><section class="md-embed"><p class="md-embed__from">Far</p><h2 id="far">Far</h2><p>Here.</p></section>'
    )
    expect(body('A line ^spot\n\n![[#^spot]]')).toContain('<section class="md-embed"><p class="md-embed__from">^spot</p><p>A line</p></section>')
    expect(body('## A\n\n![[#A]]').match(/md-embed"/g)).toHaveLength(1)
  })
})

describe('code, maths and figures in fences', () => {
  it('prints code with its language, and runs to the end when the fence is never closed', () => {
    expect(body('```py\nx = 1 < 2\n```')).toBe('<pre class="md-code" data-lang="py"><code>x = 1 &lt; 2</code></pre>')
    expect(body('~~~\n%%\n~~~')).toBe('<pre class="md-code"><code>%%</code></pre>')
    expect(body('```\nopen')).toBe('<pre class="md-code"><code>open</code></pre>')
    expect(body('```')).toBe('')
  })

  it('hands diagrams, drawings and program figures over as source', () => {
    expect(body('```mermaid\ngraph TD\n```')).toBe('<figure class="md-mermaid" data-src="graph TD"><pre>graph TD</pre></figure>')
    expect(body('```svg\n<svg/>\n```')).toBe('<figure class="md-svg" data-src="&lt;svg/&gt;"><pre>&lt;svg/&gt;</pre></figure>')
    expect(body('```memory\nx\n```')).toBe('<figure class="md-viz" data-kind="memory" data-src="x"><pre>x</pre></figure>')
  })

  it('prints display maths from a fence, a $$ block or one line', () => {
    const math = (tex: string) => `<div class="md-math md-math--block" data-tex="${tex}">${tex}</div>`
    expect([body('```math\na\n```'), markdownToHtml('$$\nb\nc\n$$').html, body('$$ d $$'), body('$$\ne')]).toEqual([math('a'), math('b\nc'), math(' d '), math('e')])
    expect(body('$$')).toBe('')
  })
})

describe('contents lists', () => {
  it('lists the headings at the levels asked for, linked to their anchors', () => {
    const html = body('```toc\nlevels: 1-2\n```\n# A\n## B\n### C')
    expect(html).toContain('<ol class="md-toc__list"><li class="md-toc__row" style="--toc-depth:0"><a href="#a">A</a></li><li class="md-toc__row" style="--toc-depth:1"><a href="#b">B</a></li></ol>')
    expect(body('```contents\nlevel: 3\n```\n## B\n### C')).toContain('<a href="#c">C</a></li></ol>')
    expect(body('```toc\n```\n# Only a title')).toBe('<h1 id="only-a-title">Only a title</h1>')
  })

  it('lists a heading by the words the page shows for it (decision 254)', () => {
    const texts = (heading: string): string => markdownToHtml(`## ${heading}`).headings[0].text
    expect(texts('snake_case_name')).toBe('snake_case_name')
    expect(texts('Use `a*b` here')).toBe('Use a*b here')
    expect(texts('See [[Plan|the plan]] and [[Notes#Part]]')).toBe('See the plan and Notes › Part')
    expect(texts('Read [the docs](https://example.com/a_b)')).toBe('Read the docs')
    expect(texts('The **plan** & _you_')).toBe('The plan & you')
    expect(texts('Results^[measured twice] $x^2$')).toBe('Results x^2')
    expect(body('```toc\nlevels: 2\n```\n## A & B\n## snake_case')).toContain('<a href="#a-b">A &amp; B</a></li><li class="md-toc__row" style="--toc-depth:0"><a href="#snakecase">snake_case</a>')
  })
})

describe('the frontmatter an export leaves out (decision 261)', () => {
  it('is the block the index reads, closing line spaces and all', () => {
    expect(body('---\ntitle: A\n--- \nBody')).toBe('<p>Body</p>')
  })
})

describe('blocks', () => {
  it('gives headings anchors that stay unique, and a name when the words give none', () => {
    const result = markdownToHtml('# Plan\n## Plan\n## *Plan*\n## ???')
    expect(result.headings.map((h) => h.id)).toEqual(['plan', 'plan-2', 'plan-3', 'section'])
    expect(result.headings[2]).toEqual({ level: 2, text: 'Plan', id: 'plan-3' })
  })

  it('hides the block ids the editor hides, in prose, headings and lists', () => {
    expect(body('Some text ^b1\n\n## Title ^b2\n\n- a ^b3')).toBe('<p>Some text</p><h2 id="title">Title</h2><ul><li>a</li></ul>')
    expect(body('```\nkeep ^b4\n```')).toBe('<pre class="md-code"><code>keep ^b4</code></pre>')
  })

  it('draws rules, joins a paragraph’s lines and drops comment blocks', () => {
    expect(body('one\ntwo\n\n---\n***\n%%\nsecret\n%%\nthree')).toBe('<p>one two</p><hr /><hr /><p>three</p>')
  })

  it('reads an aside a line at a time, as the editor and the index do (decision 249)', () => {
    expect(body('a %%x\ny%% b')).toBe('<p>a %%x y%% b</p>')
    expect(body('a\n%%a whole line%%\nb')).toBe('<p>a b</p>')
    const html = body('```toc\nlevels: 1-2\n```\n# A %%draft%%\n## B')
    expect(html).toContain('<h1 id="a">A</h1>')
    expect(html).toContain('<a href="#a">A</a>')
  })

  it('prints quotes and callouts, each kind in its tone, with a title', () => {
    expect(body('> said\n> twice')).toBe('<blockquote><p>said twice</p></blockquote>')
    expect(body('> [!warning]- Mind\n> the gap')).toBe('<div class="callout callout--warn"><p><strong>Mind</strong></p><p>the gap</p></div>')
    expect(body('> [!tip]\n> x\nafter')).toBe('<div class="callout callout--tip"><p><strong>Tip</strong></p><p>x</p></div><p>after</p>')
    expect(body('> [!custom] Odd')).toBe('<div class="callout callout--info"><p><strong>Odd</strong></p></div>')
  })

  it('prints a table with its alignments, and one with no rule row', () => {
    expect(body('| a | b | c |\n| :-- | :-: | --: |\n| 1 | **2** | 3 |\ntext')).toBe(
      '<table><thead><tr><th>a</th><th style="text-align:center">b</th><th style="text-align:right">c</th></tr></thead><tbody><tr><td>1</td><td style="text-align:center"><strong>2</strong></td><td style="text-align:right">3</td></tr></tbody></table><p>text</p>'
    )
    expect(body('| a |')).toBe('<table><thead><tr><th>a</th></tr></thead><tbody></tbody></table>')
  })

  it('nests lists by indent, numbers from where they start, and joins a continued item', () => {
    expect(body('- a\n  - b\n    more\n- c\n3. d\n4) e\n\npara')).toBe(
      '<ul><li>a<ul><li>b more</li></ul></li><li>c</li></ul><ol start="3"><li>d</li><li>e</li></ol><p>para</p>'
    )
  })

  it('draws each task’s box, an empty one too', () => {
    expect(body('- [ ]\n- [x] done\n- [/] doing\n- [-] dropped')).toBe(
      '<ul><li class="task" data-state="open"><span class="task__box" aria-hidden="true"></span></li>' +
        '<li class="task task--done" data-state="x"><span class="task__box task__box--done" aria-hidden="true"></span>done</li>' +
        '<li class="task" data-state="/">' +
        '<span class="task__box task__box--doing" aria-hidden="true"></span>doing</li>' +
        '<li class="task task--cancelled" data-state="-">' +
        '<span class="task__box task__box--cancelled" aria-hidden="true"></span>dropped</li></ul>'
    )
  })
})

describe('footnotes', () => {
  it('numbers notes by first reference and prints them at the foot, an unreferenced one last', () => {
    const html = body('A[^x] B^[inline] C[^x] D[^gone]\n\n[^x]: The **x** note\n[^spare]: Unused')
    expect(html).toContain('A<sup class="md-fn"><a href="#fn-1" id="fnref-1">1</a></sup> B<sup class="md-fn"><a href="#fn-2" id="fnref-2">2</a></sup> C<sup class="md-fn"><a href="#fn-1" id="fnref-1">1</a></sup> D<sup class="md-fn"><a href="#fn-3" id="fnref-3">3</a></sup>')
    expect(html).toContain('<li class="md-note" id="fn-1">The <strong>x</strong> note <a')
    expect(html).toContain('<li class="md-note" id="fn-3"><em>Missing note.</em> <a')
    expect(html).toContain('<li class="md-note" id="fn-4">Unused <a')
  })

  it('prints at most five hundred', () => {
    const many = Array.from({ length: 501 }, (_, i) => `^[n${i}]`).join(' ')
    expect(body(many).match(/class="md-note"/g)).toHaveLength(500)
  })
})

describe('the exporter, for any text', () => {
  const text = fc.stringMatching(/^[a-z &<>"*_`$#^[\]()|!=~%\n-]{0,40}$/)

  // The exporter's own tags; a line ending in two spaces is a hard break, `<br />`, which the list had left out, so a
  // random note that happened to end a line so failed one run in a few.
  const OWN_TAG = /<(?!\/?(?:p|a|em|strong|del|mark|code|span|sup|sub|u|li|ul|ol|h[1-6]|hr|br|blockquote|div|table|thead|tbody|tr|th|td|pre|figure|figcaption|img|section|nav|video|audio)\b)/

  it('never lets markup from the note through unescaped', () => {
    expect(markdownToHtml('<  \n!').html).not.toMatch(OWN_TAG)
    fc.assert(
      fc.property(text, (markdown) => {
        const html = markdownToHtml(markdown).html
        expect(html).not.toMatch(OWN_TAG)
      })
    )
  })
})
