/**
 * A rule, printed or exported as HTML, as the editor draws it (PROGRESS.md decision 379). Only `---`, `***` and
 * `___` printed as a rule, so `----` printed as words, and `* * *` and `- - -` as a list holding stars or dashes,
 * where the editor, as CommonMark, draws a rule for three or more of one mark with spaces between.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const body = (markdown: string): string => markdownToHtml(markdown).html.replace(/\n/g, '')

describe('a rule, printed (decision 379)', () => {
  it('is three or more of one mark, with spaces between them or not', () => {
    expect(body('a\n\n----\n\n* * *\n\n- - -\n\n_____\n\n  ***  \n\nb')).toBe(
      '<p>a</p><hr /><hr /><hr /><hr /><hr /><p>b</p>'
    )
  })

  it('is not two marks, marks mixed, or marks with words', () => {
    expect(body('--\n\n-*-\n\n- - x')).toBe('<p>--</p><p>-*-</p><ul><li>- x</li></ul>')
  })
})

describe('a rule, printed, for any marks (decision 379)', () => {
  it('is drawn for three or more of one mark, with any spaces between', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('-', '*', '_'),
        fc.array(fc.constantFrom('', ' ', '  ', '\t'), { minLength: 3, maxLength: 8 }),
        (mark, gaps) => {
          expect(body(`Above.\n\n${gaps.map((gap) => `${mark}${gap}`).join('')}\n\nBelow.`)).toBe(
            '<p>Above.</p><hr /><p>Below.</p>'
          )
        }
      )
    )
  })
})
