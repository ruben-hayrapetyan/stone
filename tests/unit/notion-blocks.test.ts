/**
 * A Notion callout comes in as a callout (PROGRESS.md decision 355). Notion's markdown export writes a callout as an
 * `<aside>` block, which Stone shows as the tags themselves around the text.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { notionCallouts } from '../../src/main/notion-blocks'

describe('a Notion callout (decision 355)', () => {
  it('is a note callout holding its lines, its icon kept', () => {
    expect(notionCallouts('Before\n\n<aside>\n💡 Pack light.\n\n</aside>\n\nAfter')).toBe(
      'Before\n\n> [!note]\n> 💡 Pack light.\n\nAfter'
    )
  })

  it('keeps its paragraphs and lists', () => {
    expect(notionCallouts('<aside>\n💡 Two things\n\n- tent\n- stove\n</aside>')).toBe(
      '> [!note]\n> 💡 Two things\n>\n> - tent\n> - stove'
    )
  })

  it('keeps its place under a list item', () => {
    expect(notionCallouts('- item\n  <aside>\n  note\n    more\n  </aside>')).toBe(
      '- item\n  > [!note]\n  > note\n  >   more'
    )
  })

  it('is code inside a code block, and is left as written when it never closes', () => {
    for (const body of ['```html\n<aside>\nx\n</aside>\n```', '~~~\n```\n<aside>\n~~~', '<aside>\nx']) {
      expect(notionCallouts(body)).toBe(body)
    }
  })

  it('is an empty callout when it holds nothing, and takes in a line set less far in than itself', () => {
    expect(notionCallouts('<aside>\n\n</aside>')).toBe('> [!note]')
    expect(notionCallouts('  <aside>\nnote\n  </aside>')).toBe('  > [!note]\n  > note')
  })

  it('may hold a code block of its own', () => {
    expect(notionCallouts('<aside>\n```\ncode\n```\n</aside>\nafter')).toBe('> [!note]\n> ```\n> code\n> ```\nafter')
  })
})

describe('a Notion callout, for any lines (decision 355)', () => {
  const line = fc.constantFrom('words', '💡 note', '- item', '', '  indented', '# heading')

  it('holds every line it held, and the page around it is as it was', () => {
    fc.assert(
      fc.property(fc.array(line, { maxLength: 6 }), fc.array(line, { maxLength: 6 }), (inside, around) => {
        const page = around.join('\n')
        const written = notionCallouts(`${page}\n<aside>\n${inside.join('\n')}\n</aside>`)
        expect(written.startsWith(`${page}\n> [!note]`)).toBe(true)
        const callout = written.slice(page.length + 1).split('\n').slice(1)
        const held = inside.join('\n').replace(/^\n+|\n+$/g, '')
        expect(callout.map((quoted) => quoted.replace(/^> ?/, '')).join('\n')).toBe(held)
        expect(notionCallouts(page)).toBe(page)
      })
    )
  })
})
