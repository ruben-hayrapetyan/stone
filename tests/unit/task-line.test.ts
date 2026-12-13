/**
 * Where a task is in its note when it is ticked from the task list (PROGRESS.md decision 466). The list knows a task by
 * its line as last indexed, and typing just before, now saved first, can move it; the line was ticked whatever it held.
 */
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { taskLineIn } from '../../src/shared/task-line'

const NOTE = ['# Chores', '', '- [ ] alpha', '- [ ] beta']

describe('the line of a task ticked from the list (decision 466)', () => {
  it('is the line it was indexed at, when that line still holds it', () => {
    expect(taskLineIn(NOTE, 3, '- [ ] beta')).toBe(3)
  })

  it('is where it went when lines were typed above it, or taken away', () => {
    expect(taskLineIn(['# Chores', 'Typed', '', '- [ ] alpha', '- [ ] beta'], 3, '- [ ] beta')).toBe(4)
    expect(taskLineIn(['# Chores', '- [ ] alpha', '- [ ] beta'], 3, '- [ ] beta')).toBe(2)
  })

  it('is the nearest of two tasks written alike, the earlier when they are as near', () => {
    const twice = ['- [ ] water', 'a', 'b', 'c', '- [ ] water']
    expect(taskLineIn(twice, 3, '- [ ] water')).toBe(4)
    expect(taskLineIn(twice, 1, '- [ ] water')).toBe(0)
    expect(taskLineIn(twice, 2, '- [ ] water')).toBe(0)
  })

  it('is none when the note no longer holds it, so no other line is ticked in its place', () => {
    expect(taskLineIn(NOTE, 3, '- [ ] gamma')).toBeNull()
    expect(taskLineIn(NOTE, 9, '- [ ] gamma')).toBeNull()
  })
})

describe('the line of a task ticked from the list, for any note', () => {
  it('holds the task, and no line nearer the one indexed does', () => {
    const line = fc.constantFrom('- [ ] a', '- [ ] b', 'text', '')
    const task = fc.constantFrom('- [ ] a', '- [ ] b')
    fc.assert(
      fc.property(fc.array(line, { maxLength: 12 }), fc.nat(14), task, (lines, at, raw) => {
        const found = taskLineIn(lines, at, raw)
        if (found === null) {
          expect(lines).not.toContain(raw)
          return
        }
        expect(lines[found]).toBe(raw)
        const nearer = lines.some((each, index) => each === raw && Math.abs(index - at) < Math.abs(found - at))
        expect(nearer).toBe(false)
      })
    )
  })
})
