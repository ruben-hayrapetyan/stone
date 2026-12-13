/**
 * An equation drawn by MathJax 2, taken from HTML by the clipper or an import (PROGRESS.md decision 404). MathJax 2,
 * which Math Stack Exchange and many academic blogs draw maths with, keeps each equation's TeX in a
 * `<script type="math/tex">` after its drawing. The script was dropped with every other, and the drawing and the
 * MathML it holds for screen readers both came in, as `E=mc2E=mc2`. An equation KaTeX draws already comes in as its
 * TeX (decision 398).
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

/** MathJax 2's drawing of `E=mc^2`, as its CommonHTML, HTML-CSS and SVG outputs frame it. */
const frame = (n: number, classes: string): string =>
  `<span class="${classes}" id="MathJax-Element-${n}-Frame" tabindex="0" role="presentation">` +
  '<span class="mjx-math" aria-hidden="true"><span class="mjx-char">E</span><span class="mjx-char">=</span>' +
  '<span class="mjx-char">mc</span><span class="mjx-char">2</span></span><span class="MJX_Assistive_MathML">' +
  '<math><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></math></span></span>'

const preview = '<span class="MathJax_Preview" style="color: inherit;"></span>'

describe('an equation drawn by MathJax 2 (decision 404)', () => {
  it('comes in as its TeX, in a sentence', () => {
    const script = '<script type="math/tex" id="MathJax-Element-1">E=mc^2</script>'
    const html = `<p>So ${preview}${frame(1, 'mjx-chtml MathJax_CHTML')}${script} holds.</p>`
    expect(htmlToMarkdown(html)).toBe('So $E=mc^2$ holds.')
  })

  it('comes in on lines of its own when the page shows it so', () => {
    const shown = `<div class="MathJax_Display">${frame(2, 'MathJax')}</div>`
    const script = '<script type="math/tex; mode=display" id="MathJax-Element-2">x^2</script>'
    const html = `<p>Square:</p>${preview}${shown}${script}<p>Done.</p>`
    expect(htmlToMarkdown(html)).toBe('Square:\n\n$$\nx^2\n$$\n\nDone.')
  })

  it('keeps the marks of its TeX that HTML would read as tags', () => {
    const script = '<script type="math/tex; mode=display">\\sum_{i<n} a_i & b > c</script>'
    expect(htmlToMarkdown(`${frame(3, 'MathJax_SVG')}${script}`)).toBe('$$\n\\sum_{i<n} a_i & b > c\n$$')
  })

  it('leaves every other script out, as before', () => {
    const scripts = '<script>var x = "<p>no</p>"</script><script type="text/x-template">x</script>'
    expect(htmlToMarkdown(`${scripts}<p>Body</p>`)).toBe('Body')
  })
})

describe('an equation drawn by MathJax 2, for any TeX (decision 404)', () => {
  it('comes in as its TeX', () => {
    const tex = fc.stringMatching(/^[a-z0-9+=^{}<>&\\]{1,12}$/)
    fc.assert(
      fc.property(tex, (written) => {
        const html = `<p>${frame(1, 'MathJax_CHTML')}<script type="math/tex">${written}</script></p>`
        expect(htmlToMarkdown(html)).toBe(`$${written}$`)
      })
    )
  })
})
