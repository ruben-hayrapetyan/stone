/**
 * A page's text keeps its look in the note (PROGRESS.md decision 507). Its words came in as written, so text that
 * reads `*not bold*` or `_term_` on the page turned to italics, `1. ` at a paragraph's start to a list, and `[[x]]` to
 * a link. A backslash now goes before such a character only where it would otherwise be markup, by the parser Stone's
 * editor reads with and by Stone's own syntax; the rest comes in without one.
 */
import { parser, GFM, Subscript, Superscript } from '@lezer/markdown'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'
import { inlineMathPattern } from '../../src/shared/inline-math'
import { TAG_NAME } from '../../src/shared/note-tags'
import { escapeTextMarks, holdTextMarks, releaseTextMarks } from '../../src/main/text-escapes'

const paragraph = (text: string): string => htmlToMarkdown(`<p>${text}</p>`)

describe('a page’s text that would be markup (decision 507)', () => {
  it('is escaped where it would turn to emphasis, strikes, code, raised or lowered text', () => {
    expect(paragraph('Text that reads *not bold* and _term_ here.')).toBe(
      String.raw`Text that reads \*not bold\* and \_term\_ here.`
    )
    expect(paragraph('**strong** ~~gone~~ `npm` 2^10^ H~2~O')).toBe(
      String.raw`\*\*strong\*\* \~\~gone\~\~ \`npm\` 2\^10\^ H\~2\~O`
    )
  })

  it('is escaped where it would start a heading, a list, a quote, a rule or a task', () => {
    const blocks = ['# Not a heading', '1. Not a list', '2) Nor this', '- Not a bullet', '&gt; Not a quote', '***']
    expect(htmlToMarkdown(blocks.map((text) => `<p>${text}</p>`).join(''))).toBe(
      [
        String.raw`\# Not a heading`,
        String.raw`1\. Not a list`,
        String.raw`2\) Nor this`,
        String.raw`\- Not a bullet`,
        String.raw`\> Not a quote`,
        String.raw`\***`
      ].join('\n\n')
    )
    expect(htmlToMarkdown('<ul><li>1. First</li><li>[ ] not a task</li></ul>')).toBe(
      String.raw`- 1\. First` + '\n' + String.raw`- \[ ] not a task`
    )
    expect(htmlToMarkdown('<blockquote><p># said</p><p>[!note] as written</p></blockquote>')).toBe(
      String.raw`> \# said` + '\n>\n' + String.raw`> \[!note] as written`
    )
    expect(paragraph('Title<br>===')).toBe('Title\n' + String.raw`\===`)
    expect(paragraph('a | b<br>--- | ---')).toBe('a | b\n' + String.raw`\--- | ---`)
    expect(paragraph('| a. | b. |<br>|---|---|')).toBe('| a. | b. |\n' + String.raw`|\---|---|`)
  })

  it('is escaped where it would be a link, a tag of HTML, an entity or an escape', () => {
    expect(paragraph('[text](https://x.com) and ![pic](a.png)')).toBe(
      String.raw`\[text]\(https://x.com) and !\[pic]\(a.png)`
    )
    expect(paragraph('&lt;b&gt;bold&lt;/b&gt;, &amp;lt;b&amp;gt; and &lt;https://x.com&gt;')).toBe(
      String.raw`\<b>bold\</b>, \&lt;b\&gt; and \<https://x.com>`
    )
    expect(paragraph(String.raw`C:\Users\*name, a \ alone`)).toBe(String.raw`C:\Users\\*name, a \ alone`)
    expect(paragraph(String.raw`ends in a backslash\<br>next`)).toBe(String.raw`ends in a backslash\\` + '\nnext')
  })

  it('is escaped where Stone’s own syntax would read it: links, highlights, comments, maths, notes, tags', () => {
    expect(paragraph('[[Note]] ==marked== %%hidden%% $x$ [^1] #tag')).toBe(
      String.raw`[\[Note]] =\=marked== %\%hidden%% \$x$ [\^1] \#tag`
    )
    const fences = ['a', String.raw`%\%`, 'b', String.raw`%\%`]
    expect(htmlToMarkdown('<p>a</p><p>%%</p><p>b</p><p>%%</p>')).toBe(fences.join('\n\n'))
    expect(paragraph('The end ^ref1')).toBe(String.raw`The end \^ref1`)
  })

  it('is left as it is where it would be nothing', () => {
    const plain =
      '5 * 3 = 15, snake_case_name, a lone * star, 50% off, $5 and $10, C# and AT&amp;T, a - b, 3.14 (pi) [1], ' +
      'x ~ y, 2^3, = sign, %% once, [a][b], 1.5 kg'
    expect(paragraph(plain)).toBe(plain.replace('&amp;', '&'))
    expect(paragraph('&nbsp;a&copy;b')).toBe('a©b')
  })

  it('leaves the page’s own markup, its code, its maths and its ciphers as they come in', () => {
    // With a character of the page's own, so the markup is looked through.
    expect(paragraph('<b>bold</b> <i>it</i> <a href="https://x.com/a_b">a link</a> <s>old</s> <mark>hi</mark>.')).toBe(
      '**bold** *it* [a link](https://x.com/a_b) ~~old~~ ==hi==.'
    )
    expect(htmlToMarkdown('<pre><code>a *b* `c` [[d]]</code></pre><p><code>*x*</code></p>')).toBe(
      '```\na *b* `c` [[d]]\n```\n\n`*x*`'
    )
    expect(htmlToMarkdown('<p><math><annotation encoding="application/x-tex">x_1^2</annotation></math></p>')).toBe(
      '$x_1^2$'
    )
    const evernote = '<div style="-en-codeblock:true"><div>a *b*</div><div>[[c]]</div></div>'
    expect(htmlToMarkdown(evernote)).toBe('```\na *b*\n[[c]]\n```')
  })

  it('keeps a link’s text and address as decisions 354 and 359 left them', () => {
    expect(paragraph('<a href="https://x.com/w">[1]</a>')).toBe(String.raw`[\[1\]](https://x.com/w)`)
    expect(paragraph('<a href="https://x.com/a_b_c">https://x.com/a_b_c</a>')).toBe('https://x.com/a_b_c')
    expect(paragraph('<a href="https://x.com/s">*starred*</a>')).toBe(String.raw`[\*starred\*](https://x.com/s)`)
  })
})

describe('a long page’s text that would be markup (decision 507)', () => {
  // How long it takes is the next test's; 20,000 paragraphs came near the time a test is allowed on debian while the
  // UI suite ran beside it, where 5,000 hold every escape as well.
  it('comes in whole from a long page', () => {
    const paragraphs = htmlToMarkdown('<p>*a* [[b]] 1. c</p>'.repeat(5_000)).split('\n\n')
    expect(paragraphs).toHaveLength(5_000)
    expect(new Set(paragraphs)).toEqual(new Set([String.raw`\*a\* [\[b]] 1. c`]))
  })

  // One backslash at a time, each copying the whole text, 20,000 paragraphs took 13 s. Timed against a page a
  // quarter as long, the fastest of three runs each, so a busy machine slows both alike: escaped together, four times
  // the page takes about four times as long; one at a time, about sixteen.
  it('takes time in step with the page’s length, not its square', () => {
    const fastest = (paragraphs: number): number => {
      const html = '<p>*a* [[b]] 1. c</p>'.repeat(paragraphs)
      return Math.min(
        ...[1, 2, 3].map(() => {
          const started = performance.now()
          htmlToMarkdown(html)
          return performance.now() - started
        })
      )
    }
    expect(fastest(8_000) / fastest(2_000)).toBeLessThan(8)
  }, 60_000)
})

describe('the held characters (decision 507)', () => {
  it('are the page’s own, outside code, scripts, maths and ciphers, and come back as written', () => {
    const page = '<p a="*">*x* &amp; &#42;</p><code>*c*</code><en-crypt>ab==</en-crypt><style>*{}</style>'
    const held = holdTextMarks(page)
    expect(held).toContain('<p a="*">')
    expect(held).toContain('<code>*c*</code><en-crypt>ab==</en-crypt><style>*{}</style>')
    expect(held).not.toContain('*x*')
    expect(releaseTextMarks(held)).toBe(page.replace('&amp; &#42;', '& *'))
  })

  it('are none inside Evernote’s code block, however deep, and the page’s again past its end', () => {
    const page = '<div style="-en-codeblock:true"><div><div>*a*</div></div><br/>*b*</div><p>*c*</p>'
    expect(holdTextMarks(page).startsWith('<div style="-en-codeblock:true"><div><div>*a*</div></div><br/>*b*</div>'))
      .toBe(true)
    expect(holdTextMarks(page)).not.toContain('*c*')
  })

  it('are escaped only where they are markup, and markdown of the page’s own is left', () => {
    expect(escapeTextMarks(releaseTextMarks('*a*'))).toBe('*a*')
    expect(escapeTextMarks(holdTextMarks('*a*'))).toBe(String.raw`\*a\*`)
    expect(escapeTextMarks('')).toBe('')
  })
})

const markdown = parser.configure([GFM, Subscript, Superscript])
// What a reader shows of a backslash before punctuation: the punctuation alone.
const shown = (text: string): string => text.replace(/\\([!-/:-@[-`{-~])/g, '$1')
// Stone's own syntax as its editor finds it: links by name, highlights, comments, maths, notes and tags.
const STONE_SYNTAX = [
  /(!)?\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/,
  /==(?=\S)([^\n]*?\S)==/,
  /%%.*?%%/,
  /^\s*%%\s*$/,
  inlineMathPattern(),
  /\[\^([^\]]+)\]/,
  new RegExp(String.raw`(?:^|\s)(#${TAG_NAME})`, 'u')
]

/**
 * The kinds of markup a reader finds in `text`, apart from paragraphs, escapes and bare addresses. `[a]` and `![a]`
 * read as a link and a picture only where a definition names them, and a note holds none.
 */
function markupIn(text: string): string[] {
  const found: string[] = []
  markdown.parse(text).iterate({
    enter: ({ name, node }) => {
      const linked = name === 'Link' || name === 'Image'
      const nowhere = linked && !node.getChildren('LinkMark').some((mark) => text[mark.from] === '(')
      if (nowhere) return false
      if (!['Document', 'Paragraph', 'Escape', 'URL'].includes(name)) found.push(name)
    }
  })
  return found
}

describe('a page’s text, for any words and markdown characters (decision 507)', () => {
  it('shows as the page wrote it, with no markup of its own', () => {
    const piece = fc.constantFrom(...'ab1 *_`[]()#=%$~^<>&\\-+.!:|'.split(''), 'x y', '[[', '==', '%%')
    fc.assert(
      fc.property(fc.array(piece, { maxLength: 30 }), (pieces) => {
        const text = pieces.join('').replace(/\s+/g, ' ').trim()
        const html = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        const note = paragraph(html)
        expect(markupIn(note)).toEqual([])
        expect(STONE_SYNTAX.filter((syntax) => syntax.test(note))).toEqual([])
        expect(shown(note)).toBe(text)
      })
    )
  })
})
