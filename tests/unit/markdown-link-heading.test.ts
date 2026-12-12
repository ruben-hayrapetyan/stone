/**
 * Following a markdown link to a heading as Obsidian writes it, `[x](Meetings.md#Meeting%20with%20John)`, goes to that
 * heading (PROGRESS.md decision 311). The path was unescaped and the heading was not, so the link looked for a
 * heading named "Meeting%20with%20John" and opened the note at its top.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { markdownLinkGoal } from '../../src/shared/markdown-link'

const vault = (...notes: string[]) => (relPath: string): boolean => notes.includes(relPath)

describe('a markdown link to a heading (decision 311)', () => {
  it('names the heading unescaped', () => {
    expect(markdownLinkGoal('Meetings.md#Meeting%20with%20John', 'From.md', vault('Meetings.md'))).toEqual({
      kind: 'note',
      target: 'Meetings#Meeting with John'
    })
    expect(markdownLinkGoal('#Q%26A%2C%20part%202', 'Work/From.md', vault())).toEqual({ kind: 'note', target: 'Work/From#Q&A, part 2' })
  })

  it('keeps a heading written plainly, a block, and a stray percent sign as written', () => {
    expect(markdownLinkGoal('<Meetings.md#Meeting with John>', 'From.md', vault('Meetings.md'))).toEqual({
      kind: 'note',
      target: 'Meetings#Meeting with John'
    })
    expect(markdownLinkGoal('Plan.md#^step-2', 'From.md', vault('Plan.md'))).toEqual({ kind: 'note', target: 'Plan#^step-2' })
    expect(markdownLinkGoal('Plan.md#50%off', 'From.md', vault('Plan.md'))).toEqual({ kind: 'note', target: 'Plan#50%off' })
  })
})

describe('a markdown link to a heading, for any heading words (decision 311)', () => {
  const words = fc.stringMatching(/^[A-Za-z][A-Za-z ,&'()]{0,14}[A-Za-z]$/)

  it('names the heading as it is written in the note', () => {
    fc.assert(
      fc.property(words, (heading) => {
        const goal = markdownLinkGoal(`Meetings.md#${encodeURIComponent(heading)}`, 'From.md', vault('Meetings.md'))
        expect(goal).toEqual({ kind: 'note', target: `Meetings#${heading}` })
      })
    )
  })
})
