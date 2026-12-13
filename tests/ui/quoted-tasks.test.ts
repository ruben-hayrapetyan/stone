/**
 * Lists and tasks inside a quote or a callout are drawn and counted (PROGRESS.md decision 491). `> - [ ] call Sam`
 * showed as raw text with no box to tick, the note's count and the task views left it out, and Mod+Enter on a quoted
 * line put `- [ ]` before its `>`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTE = [
  '# Today',
  '',
  '> [!todo] Calls',
  '> - [ ] call Sam',
  '> - [x] call Ann',
  '',
  '> - plain item',
  '>   - nested item',
  '',
  '> a thought',
  '',
  '- [ ] outside',
  ''
].join('\n')

beforeAll(() => {
  writeVault(vault, { 'Today.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const PANE = '.note[data-focused="true"] .cm-content'
const count = (selector: string): number => evalIn(`document.querySelectorAll('${PANE} ${selector}').length`)
const read = (): string => fs.readFileSync(path.join(vault, 'Today.md'), 'utf8')

describe('tasks and lists in a quote or a callout (decision 491)', () => {
  it('are counted under the note’s title', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Today.md'))
    const subline = await until(
      () => evalIn<string>("document.querySelector('.note__subline')?.innerText ?? ''"),
      (text) => text.includes('tasks'),
      5000
    )
    expect(subline).toContain('1/3 tasks')
  })

  it('are drawn with checkboxes and bullets', async () => {
    ok(dir, 'run', 'focus-tree')
    expect(await until(() => [count('.cm-checkbox'), count('.cm-bullet')], ([boxes]) => boxes === 3, 5000)).toEqual([
      3, 2
    ])
  })

  it('are ticked in the editor and from the task list, their > marks kept', async () => {
    // The first box is call Sam's; marked so the click names one element.
    evalIn(`document.querySelector('${PANE} .cm-checkbox').dataset.pick = 'sam'`)
    ok(dir, 'click', 'css=[data-pick="sam"]')
    await until(read, (text) => text.includes('> - [x] call Sam') || text.includes('> - [/] call Sam'), 5000)
    const tasks = await until(
      () => ok(dir, 'state', 'tasks').tasks as { raw: string }[],
      (all) => all.some((task) => task.raw === '> - [x] call Ann')
    )
    ok(dir, 'call', 'toggleTask', JSON.stringify(tasks.find((task) => task.raw === '> - [x] call Ann')))
    expect(await until(read, (text) => text.includes('> - [ ] call Ann'), 8000)).toContain('> - [ ] call Ann')
  })

  it('are made in a quote by Mod+Enter after its > marks', async () => {
    const content = (ok(dir, 'doc') as { content: string }).content
    ok(dir, 'select', String(content.indexOf('a thought') + 'a thought'.length))
    ok(dir, 'press', 'Mod+Enter')
    expect(await until(read, (text) => text.includes('> - [ ] a thought'), 8000)).toContain('> - [ ] a thought')
  })
})
