/**
 * Ticking a task writes the day it was done, `✅ 2026-12-14`, and unticking takes it off, as Obsidian Tasks does
 * (PROGRESS.md decision 604, the third audit's editor 19, built as the user chose on 2026-12-14). Stone read the date
 * but never wrote it, and an unticked task kept its old one.
 */
import { describe, expect, it } from 'vitest'
import { linesWithStatus } from '../../src/shared/task-syntax'

const TODAY = '2026-12-14'
const done = (line: string): string[] => linesWithStatus(line, 'done', TODAY)

describe('a task’s done day (decision 604)', () => {
  it('is written at the end of a task ticked', () => {
    expect(done('- [ ] Highest ⏫ priority')).toEqual(['- [x] Highest ⏫ priority ✅ 2026-12-14'])
    expect(done('- [ ] Pay the rent  ')).toEqual(['- [x] Pay the rent ✅ 2026-12-14'])
    expect(done('> - [ ] In a quote')).toEqual(['> - [x] In a quote ✅ 2026-12-14'])
  })

  it('goes before the block id a task ends with, which has to stay last', () => {
    expect(done('- [ ] Pay ^pay')).toEqual(['- [x] Pay ✅ 2026-12-14 ^pay'])
  })

  it('is kept when the task has one already', () => {
    expect(done('- [x] Done task ✅ 2026-12-13')).toEqual(['- [x] Done task ✅ 2026-12-13'])
  })

  it('is taken off a task unticked, started or cancelled', () => {
    expect(linesWithStatus('- [x] Done task ✅ 2026-12-13', 'todo', TODAY)).toEqual(['- [ ] Done task'])
    expect(linesWithStatus('- [x] Done ✅ 2026-12-13 #work', 'doing', TODAY)).toEqual(['- [/] Done #work'])
    expect(linesWithStatus('- [x] Done ✅2026-12-13 ^id', 'cancelled', TODAY)).toEqual(['- [-] Done ^id'])
  })

  it('is written on the done copy of a repeating task, not on the next one', () => {
    expect(done('- [ ] Water the plants @2026-12-14 &daily')).toEqual([
      '- [ ] Water the plants @2026-12-15 &daily',
      '- [x] Water the plants @2026-12-14 &daily ✅ 2026-12-14'
    ])
  })

  it('leaves a line that is no task as it is', () => {
    expect(done('Just words')).toEqual(['Just words'])
  })
})
