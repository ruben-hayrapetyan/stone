/**
 * An equation on a page, taken from HTML by the clipper or an import (PROGRESS.md decision 398). KaTeX, which
 * Notion's HTML export and many blogs draw maths with, writes each equation three times over: as MathML for screen
 * readers, as its TeX in an `<annotation>`, and as the letters it draws, hidden from screen readers. All three came
 * in, as `E=mc2E=mc^2E=mc2`. Stone draws `$…$` and `$$…$$` with KaTeX, so an equation comes in as its TeX.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

// KaTeX marks an equation shown on lines of its own `display="block"`, as MathML does.
const mathml = (tex: string, display = false): string =>
  `<math xmlns="http://www.w3.org/1998/Math/MathML"${display ? ' display="block"' : ''}>` +
  '<semantics><mrow><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></mrow>' +
  `<annotation encoding="application/x-tex">${tex}</annotation></semantics></math>`

const katex = (tex: string, display = false): string =>
  `<span class="katex"><span class="katex-mathml">${mathml(tex, display)}</span>` +
  '<span class="katex-html" aria-hidden="true"><span class="base">' +
  '<span class="mord mathnormal">E</span><span class="mrel">=</span>' +
  '<span class="mord"><span class="mord mathnormal">c</span><span class="msupsub">2</span></span></span></span></span>'

describe('an equation on a page (decision 398)', () => {
  it('comes in as its TeX, in a sentence', () => {
    expect(htmlToMarkdown(`<p>Energy is ${katex('E=mc^2')} here.</p>`)).toBe('Energy is $E=mc^2$ here.')
  })

  it('comes in on lines of its own when the page shows it so', () => {
    const notion =
      '<figure class="equation"><style>@import url(katex.css)</style><div class="equation-container">' +
      `<span class="katex-display">${katex('E=mc^2', true)}</span></div></figure>`
    expect(htmlToMarkdown(`<p>Before.</p>${notion}<p>After.</p>`)).toBe('Before.\n\n$$\nE=mc^2\n$$\n\nAfter.')
  })

  it('comes in from MathML that names its TeX, inline or shown apart', () => {
    expect(htmlToMarkdown(`<p>So ${mathml('a^2')} holds.</p>`)).toBe('So $a^2$ holds.')
    expect(htmlToMarkdown(mathml('a^2', true))).toBe('$$\na^2\n$$')
  })

  it('keeps its TeX’s own marks, which markdown would read as emphasis or a tag', () => {
    expect(htmlToMarkdown(`<p>${katex('a_1 * b_2 &lt; x')}</p>`)).toBe('$a_1 * b_2 < x$')
  })

  it('leaves MathML without TeX as the letters it shows', () => {
    expect(htmlToMarkdown('<p>So <math><mi>x</mi><mo>+</mo><mn>1</mn></math>.</p>')).toBe('So x+1.')
  })
})

describe('an equation on a page, for any TeX (decision 398)', () => {
  it('comes in as its TeX, its spaces run together as TeX reads them', () => {
    const tex = fc.stringMatching(/^[a-z0-9+=^{}\\ ]{1,12}$/).filter((text) => text.trim() === text)
    fc.assert(
      fc.property(tex, (written) => {
        expect(htmlToMarkdown(`<p>${katex(written)}</p>`)).toBe(`$${written.replace(/ +/g, ' ')}$`)
      })
    )
  })
})
