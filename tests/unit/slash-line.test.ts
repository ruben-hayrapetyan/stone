/**
 * A block picked from the slash menu after words on a line (third audit, editor 2). The block replaced the line from
 * its start to the slash: `Keep these words. /heading 2` left `## `, a quote's `>` went, and the task left its
 * callout. The line now becomes the block with its words kept, as Obsidian's and Notion's menus turn a line into one,
 * inside the quote marks and indent it sits in; a block of several lines comes on the line below the words.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { lineBlock } from '../../src/renderer/src/editor/slash-line'
import { CARET } from '../../src/renderer/src/lib/latex'

/** The line as written, with `|` where the caret lands. */
function made(before: string, snippet: string): string {
  const { insert, caret } = lineBlock(before, snippet.replace('|', CARET))
  return `${insert.slice(0, caret)}|${insert.slice(caret)}`
}

describe('a whole-line block picked after words (third audit, editor 2)', () => {
  it('turns the line into the block and keeps its words, the caret after them', () => {
    expect(made('Keep these words. ', '## |')).toBe('## Keep these words.|')
    expect(made('Buy milk ', '- [ ] | @tomorrow')).toBe('- [ ] Buy milk| @tomorrow')
  })

  it('is the block alone on a line holding nothing else', () => {
    expect(made('', '## |')).toBe('## |')
    expect(made('', '---')).toBe('---|')
  })

  it('takes the place of the line’s own mark: a heading’s, a list item’s or a task’s', () => {
    expect(made('- [ ] buy milk ', '- [ ] |')).toBe('- [ ] buy milk|')
    expect(made('2. ', '### |')).toBe('### |')
    expect(made('1. [x] done ', '- |')).toBe('- done|')
    expect(made('### Title ', '# |')).toBe('# Title|')
    expect(made('* item ', '> |')).toBe('> item|')
  })

  it('stays inside the quote or callout, and at the indent, the line sits in', () => {
    expect(made('> ', '- [ ] |')).toBe('> - [ ] |')
    expect(made('> > Quoted ', '## |')).toBe('> > ## Quoted|')
    expect(made('  - ', '- [ ] |')).toBe('  - [ ] |')
  })

  it('writes a block of several lines in the quote, each line of it with the quote’s marks', () => {
    expect(made('', '```\n|\n```')).toBe('```\n|\n```')
    expect(made('> ', '```\n|\n```')).toBe('> ```\n> |\n> ```')
  })

  it('puts a block of several lines below the words, which stay on their line', () => {
    expect(made('Some text ', '---\n|')).toBe('Some text\n---\n|')
    expect(made('> Note ', '```py\n|\n```')).toBe('> Note\n> ```py\n> |\n> ```')
  })
})

describe('a whole-line block picked after words, for any words', () => {
  const words = fc.string({ minLength: 1, maxLength: 12 }).filter((text) => /^[a-z][a-z .]*$/i.test(text))
  const quote = fc.constantFrom('', '> ', '> > ')

  it('keeps the words and the quote marks, the block’s mark between them', () => {
    fc.assert(
      fc.property(quote, words, (marks, text) => {
        const { insert, caret } = lineBlock(`${marks}${text} `, `## ${CARET}`)
        expect(insert).toBe(`${marks}## ${text.trimEnd()}`)
        expect(caret).toBe(insert.length)
      })
    )
  })
})
