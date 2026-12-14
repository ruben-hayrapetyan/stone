/**
 * What a click on a task's box does (PROGRESS.md decision 556, the third audit's editor 18). A cancelled task clicked
 * was marked done; Obsidian and Obsidian Tasks send it back to to do.
 */
import { describe, expect, it } from 'vitest'
import { clickedStatus } from '../../src/shared/task-syntax'

describe('clickedStatus', () => {
  it('ticks a task to do or under way', () => {
    expect(clickedStatus('todo', false)).toBe('done')
    expect(clickedStatus('doing', false)).toBe('done')
  })

  it('sends a done task, and a cancelled one, back to to do', () => {
    expect(clickedStatus('done', false)).toBe('todo')
    expect(clickedStatus('cancelled', false)).toBe('todo')
  })

  it('steps through the cycle with ⌥', () => {
    expect(clickedStatus('todo', true)).toBe('doing')
    expect(clickedStatus('doing', true)).toBe('done')
    expect(clickedStatus('cancelled', true)).toBe('todo')
  })
})
