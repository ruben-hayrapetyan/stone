/**
 * A Notion property's values in its HTML export (PROGRESS.md decision 410). Notion writes each value of a
 * multi-select as a `<span class="selected-value">` beside the next, with nothing between them, and only its style
 * draws them apart, so a page tagged "Urgent" and "Work" came in tagged "UrgentWork".
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const value = (text: string): string => `<span class="selected-value select-value-color-blue">${text}</span>`
const icon = '<span class="icon property-icon"><svg viewBox="0 0 16 16"><path d="M1 1h14"></path></svg></span>'

describe('a Notion property’s values in its HTML export (decision 410)', () => {
  it('come in apart, in a page’s properties', () => {
    const values = `<td>${value('Urgent')}${value('Work')}</td>`
    const row = `<tr class="property-row property-row-multi_select"><th>${icon}Tags</th>${values}</tr>`
    expect(htmlToMarkdown(`<table class="properties"><tbody>${row}</tbody></table>`)).toBe(
      '| Tags | Urgent, Work |\n| --- | --- |'
    )
  })

  it('come in apart in a database’s cell, and a single value as it was', () => {
    const head = `<thead><tr><th>${icon}Name</th><th>${icon}Tags</th></tr></thead>`
    const rows =
      `<tr><td>Plan</td><td>${value('a')}${value('b')}${value('c')}</td></tr>` +
      `<tr><td>Ship</td><td>${value('d')}</td></tr>`
    expect(htmlToMarkdown(`<table class="collection-content">${head}<tbody>${rows}</tbody></table>`)).toBe(
      '| Name | Tags |\n| --- | --- |\n| Plan | a, b, c |\n| Ship | d |'
    )
  })

  it('leave spans of any other kind side by side, as a page draws them', () => {
    expect(htmlToMarkdown('<p><span class="a">Note</span><span class="b">book</span></p>')).toBe('Notebook')
  })
})

describe('a Notion property’s values, for any values (decision 410)', () => {
  it('come in each whole, in order, apart', () => {
    const words = fc.array(fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,8}$/), { minLength: 1, maxLength: 5 })
    fc.assert(
      fc.property(words, (texts) => {
        expect(htmlToMarkdown(`<p>${texts.map(value).join('')}</p>`)).toBe(texts.join(', '))
      })
    )
  })
})
