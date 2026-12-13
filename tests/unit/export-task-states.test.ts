import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownToHtml } from '../../src/shared/markdown-html'

const body = (markdown: string): string => markdownToHtml(markdown).html.replace(/\n/g, '')

describe('a task exported or printed, by its state (decision 433)', () => {
  it('marks a cancelled task as cancelled, its box and its words', () => {
    expect(body('- [-] Fix the gate')).toBe(
      '<ul><li class="task task--cancelled" data-state="-">' +
        '<span class="task__box task__box--cancelled" aria-hidden="true"></span>Fix the gate</li></ul>'
    )
  })

  it('marks the box of a task under way', () => {
    expect(body('- [/] Paint the fence')).toBe(
      '<ul><li class="task" data-state="/">' +
        '<span class="task__box task__box--doing" aria-hidden="true"></span>Paint the fence</li></ul>'
    )
  })

  it('leaves an open task plain and a done one done, as before', () => {
    expect(body('- [ ] Pay rent\n- [X] Buy milk')).toBe(
      '<ul><li class="task" data-state="open"><span class="task__box" aria-hidden="true"></span>Pay rent</li>' +
        '<li class="task task--done" data-state="x">' +
        '<span class="task__box task__box--done" aria-hidden="true"></span>Buy milk</li></ul>'
    )
  })
})

describe('a task exported, for any state', () => {
  const boxes: Record<string, string> = {
    ' ': '',
    x: ' task__box--done',
    X: ' task__box--done',
    '/': ' task__box--doing',
    '-': ' task__box--cancelled'
  }

  it('draws its box by its state, and strikes only a done or cancelled task', () => {
    fc.assert(
      fc.property(fc.constantFrom(' ', 'x', 'X', '/', '-'), fc.stringMatching(/^[a-z]{1,8}$/), (mark, words) => {
        const html = body(`- [${mark}] ${words}`)
        expect(html).toContain(`<span class="task__box${boxes[mark]}" aria-hidden="true"></span>${words}`)
        const struck = /task--(done|cancelled)/.test(html)
        expect(struck).toBe(['x', 'X', '-'].includes(mark))
      })
    )
  })
})
