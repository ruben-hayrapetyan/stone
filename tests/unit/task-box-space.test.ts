/**
 * A task's box is followed by a space or the line's end, `- [x] done` or `- [ ]`, as GitHub reads it
 * (PROGRESS.md decision 298). `- [x]done` is a list item. The editor's parser, its list layout, the format commands
 * and the export already read it so. The index, the Tasks panel, the problems and the excerpt took it for a done task
 * named "done", and the editor drew a ticked box followed by "xdone".
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { parseNote } from '../../src/main/vault/parse'
import { noteExcerpt } from '../../src/shared/note-excerpt'
import { noteProblems, problemLookup } from '../../src/shared/problems'
import { isTaskLine, parseTaskLine } from '../../src/shared/task-syntax'

const stat = { mtimeMs: 0, birthtimeMs: 0, size: 0 }
const tasksOf = (content: string) => parseNote('List.md', '/v/List.md', content, stat).tasks
const lookup = problemLookup([], [])

describe('a task’s box (decision 298)', () => {
  it('is followed by a space, a tab or the line’s end', () => {
    expect(isTaskLine('- [x] done')).toBe(true)
    expect(isTaskLine('1. [/]\tunder way')).toBe(true)
    expect(isTaskLine('- [ ]')).toBe(true)
    expect(parseTaskLine('- [ ]', 'List.md', 0)).toMatchObject({ text: '', status: 'todo' })
  })

  it('with a word against it is no task: not in the index, the Tasks panel or the problems', () => {
    expect(isTaskLine('- [x]done')).toBe(false)
    expect(parseTaskLine('* [-]dropped', 'List.md', 0)).toBeNull()
    expect(tasksOf('- [x]done\n- [ ] real\n').map((task) => task.text)).toEqual(['real'])
    expect(noteProblems('- [x]done @2026-13-45\n', lookup)).toEqual([])
    expect(noteProblems('- [ ] due @2026-13-45\n', lookup).map((problem) => problem.code)).toEqual(['bad-date'])
  })

  it('with a word against it stays in the excerpt as a list item does, box and all', () => {
    expect(noteExcerpt('- plain\n- [x]done\n- [ ] real\n', 'List.md')).toBe('- plain - [x]done real')
  })
})

describe('a task’s box, for any status and words (decision 298)', () => {
  const words = fc.stringMatching(/^[a-z]{1,4}(?: [a-z]{1,4}){0,2}$/)

  it('makes a task with a space after it and none without', () => {
    fc.assert(
      fc.property(fc.constantFrom(' ', 'x', 'X', '/', '-'), words, (status, text) => {
        expect(isTaskLine(`- [${status}]${text}`)).toBe(false)
        expect(parseTaskLine(`- [${status}] ${text}`, 'List.md', 0)?.text).toBe(text)
      })
    )
  })
})
