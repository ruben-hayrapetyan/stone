/**
 * A note exported as HTML shows its maths set, as the editor and print do (PROGRESS.md decision 554, the third audit's
 * editor 16). The page held the TeX source and no KaTeX, so a browser showed `x^2 + y^2 = z^2`. The maths is set as
 * MathML, which a browser draws with no script, stylesheet or font beside the page.
 */
import { describe, expect, it } from 'vitest'
import { mathAsMathml } from '../../src/shared/math-mathml'
import { collectLatexMacros } from '../../src/shared/latex-macros'

describe('mathAsMathml', () => {
  it('sets inline maths as MathML in place, keeping its source', () => {
    const html = mathAsMathml('<p>So <span class="md-math" data-tex="x^2">x^2</span>.</p>', '')
    expect(html).toMatch(/^<p>So <span class="md-math" data-tex="x\^2"><span class="katex"><math /)
    expect(html).toContain('<msup><mi>x</mi><mn>2</mn></msup>')
    expect(html).not.toContain('display="block"')
    expect(html.endsWith('</math></span></span>.</p>')).toBe(true)
  })

  it('sets a block as a displayed equation', () => {
    const html = mathAsMathml('<div class="md-math md-math--block" data-tex="\\frac{1}{2}">\\frac{1}{2}</div>', '')
    expect(html).toContain('display="block"')
    expect(html).toContain('<mfrac><mn>1</mn><mn>2</mn></mfrac>')
    expect(html.startsWith('<div class="md-math md-math--block" data-tex="\\frac{1}{2}">')).toBe(true)
  })

  it('reads the source as written, its escaped characters back', () => {
    expect(mathAsMathml('<span class="md-math" data-tex="a &lt; b">a &lt; b</span>', '')).toContain('<mo>&lt;</mo>')
  })

  it('uses the macros the note defines', () => {
    const html = mathAsMathml('<span class="md-math" data-tex="\\R">\\R</span>', '$\\newcommand{\\R}{\\mathbb{R}}$')
    expect(html).toContain('<mi mathvariant="double-struck">R</mi>')
  })

  it('shows maths it cannot read as its source, marked', () => {
    const html = mathAsMathml('<span class="md-math" data-tex="\\frac{1">\\frac{1</span>', '')
    expect(html).toContain('katex-error')
    expect(html).toContain('\\frac{1')
  })

  it('leaves a page with no maths as it was', () => {
    expect(mathAsMathml('<p>No <code>$x$</code> here.</p>', '')).toBe('<p>No <code>$x$</code> here.</p>')
  })
})

describe('collectLatexMacros', () => {
  it('reads \\newcommand, \\renewcommand and \\def, with or without braces round the name', () => {
    const text =
      '\\newcommand{\\R}{\\mathbb{R}} \\renewcommand\\N{\\mathbb{N}} \\newcommand{\\pair}[2]{(#1, #2)} ' +
      '\\def\\e{\\varepsilon}'
    expect(collectLatexMacros(text)).toEqual({
      '\\R': '\\mathbb{R}',
      '\\N': '\\mathbb{N}',
      '\\pair': '(#1, #2)',
      '\\e': '\\varepsilon'
    })
  })

  it('reads nothing from a note with no macros', () => {
    expect(collectLatexMacros('Plain $x$ text.')).toEqual({})
  })
})
