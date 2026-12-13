/**
 * A to-do in Notion's HTML export (PROGRESS.md decision 395). Notion draws a to-do's box as an empty
 * `<div class="checkbox checkbox-on">`, which came in as nothing, so each to-do came in as a plain list item and
 * whether it was done was lost.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { htmlToMarkdown } from '../../src/main/html-markdown'

const todo = (state: 'on' | 'off', text: string, inside = ''): string =>
  `<ul class="to-do-list"><li><div class="checkbox checkbox-${state}"></div> ` +
  `<span class="to-do-children-${state === 'on' ? 'checked' : 'unchecked'}">${text}</span>` +
  `<div class="indented">${inside}</div></li></ul>`

describe('a to-do in Notion’s HTML export (decision 395)', () => {
  it('comes in as a task, ticked or not', () => {
    expect(htmlToMarkdown(todo('on', 'Done thing') + todo('off', 'Open thing'))).toBe(
      '- [x] Done thing\n\n- [ ] Open thing'
    )
  })

  it('keeps what is indented under it', () => {
    // Notion's indented block puts a blank line above it, as a nested list may have.
    expect(htmlToMarkdown(todo('off', 'Pack', todo('on', 'Socks')))).toBe('- [ ] Pack\n\n  - [x] Socks')
  })

  it('leaves a box outside a list as it was', () => {
    expect(htmlToMarkdown('<p><div class="checkbox checkbox-on"></div> Agree</p>')).toBe('Agree')
  })
})

describe('a to-do in Notion’s HTML export, for any words (decision 395)', () => {
  it('comes in as a task, ticked or not', () => {
    const word = fc.stringMatching(/^[a-z]{1,8}$/)
    const words = fc.array(word, { minLength: 1, maxLength: 4 }).map((all) => all.join(' '))
    fc.assert(
      fc.property(fc.constantFrom('on' as const, 'off' as const), words, (state, text) => {
        expect(htmlToMarkdown(todo(state, text))).toBe(`- [${state === 'on' ? 'x' : ' '}] ${text}`)
      })
    )
  })
})
