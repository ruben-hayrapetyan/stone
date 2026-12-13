/**
 * A task with an aside in it is ticked from the task list (PROGRESS.md decision 487). Since decision 466 main finds a
 * task by its line as indexed, and the index kept that line with its `%%` asides cut, so `- [ ] Call Sam %%about the
 * deal%%` was never found, and ticking it said "That task has moved".
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { taskLineIn } from '../../src/shared/task-line'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const tasksOf = (lines: string[]) => parseNote('Calls.md', '/v/Calls.md', lines.join('\n'), stat).tasks

describe('a task with an aside, ticked from the list (decision 487)', () => {
  it('is found at its line as written, below frontmatter too', () => {
    const lines = [
      '---',
      'kind: calls',
      '---',
      '- [ ] Call Sam %%about the deal%% 📅 2026-12-14',
      '- [ ] Call Ann <!-- maybe --> %%x%%',
      '- [ ] Call Bo'
    ]
    const tasks = tasksOf(lines)
    expect(tasks.map((task) => task.text)).toEqual(['Call Sam', 'Call Ann', 'Call Bo'])
    expect(tasks.map((task) => taskLineIn(lines, task.line, task.raw))).toEqual([3, 4, 5])
  })
})

describe('a task with asides, for any words (decision 487)', () => {
  const words = fc.stringMatching(/^[a-z][a-z ]{0,10}[a-z]$/)

  it('is found at its line as written', () => {
    fc.assert(
      fc.property(words, fc.array(words, { maxLength: 3 }), (text, asides) => {
        const line = `- [ ] ${text}${asides.map((aside) => ` %%${aside}%%`).join('')}`
        const lines = ['# Calls', line]
        const [task] = tasksOf(lines)
        expect(taskLineIn(lines, task.line, task.raw)).toBe(1)
      })
    )
  })
})
