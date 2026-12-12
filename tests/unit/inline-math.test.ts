import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { inlineMathPattern } from '../../src/shared/inline-math'
import { markdownToHtml } from '../../src/shared/markdown-html'

/**
 * `$…$` inline maths as Pandoc and Obsidian read it (PROGRESS.md decision 240): the opening `$` before a non-space,
 * the closing one after a non-space and before no digit. The editor and the exporter each read any two dollars on a
 * line as an equation, so "$5 and $10" showed and printed as maths reading "5 and".
 */

const maths = (text: string): string[] => [...text.matchAll(inlineMathPattern())].map((m) => m[1])

describe('inline maths', () => {
  it('is what stands between two dollars that hug it', () => {
    expect(maths('$x$, $a + b$ and $c$.')).toEqual(['x', 'a + b', 'c'])
    expect(maths('area $x^2$b')).toEqual(['x^2'])
  })

  it('is never a pair of prices, an escaped dollar, a spaced dollar or display maths', () => {
    expect(maths('$5 and $10')).toEqual([])
    expect(maths('$20,000 and $30,000')).toEqual([])
    expect(maths('a $x$5 b')).toEqual([])
    expect(maths('\\$x$ and $ y $')).toEqual([])
    expect(maths('see $$x$$ here')).toEqual([])
  })

  it('prints as the editor shows it', () => {
    expect(markdownToHtml('Costs $5 and $10; area $x^2$.').html).toBe(
      '<p>Costs $5 and $10; area <span class="md-math" data-tex="x^2">x^2</span>.</p>'
    )
  })
})

describe('inline maths, for any run of prices', () => {
  it('finds no equation in prose that only names amounts', () => {
    const price = fc.integer({ min: 0, max: 99999 }).map((n) => `$${n}`)
    const word = fc.constantFrom('and', 'or', 'costs', 'then', ',', '.')
    fc.assert(
      fc.property(fc.array(fc.oneof(price, word), { maxLength: 12 }), (parts) => {
        expect(maths(parts.join(' '))).toEqual([])
      })
    )
  })
})
