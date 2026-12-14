/**
 * Ticking a task writes the day it was done and unticking takes it off, as Obsidian Tasks does (PROGRESS.md decision
 * 604, the third audit's editor 19). Stone read `✅ 2026-12-13` but never wrote it, and an unticked task kept its
 * old one.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Tasks.md': '- [ ] Highest ⏫ priority\n- [x] Done task ✅ 2026-12-13\n\nEnd.\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Tasks.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const content = (): string => ok(dir, 'doc').content as string
const box = (n: number): string => `css=.note[data-focused="true"] .cm-line:nth-child(${n}) .cm-checkbox`
const today = (): string => ok(dir, 'eval', 'new Date().toLocaleDateString("sv")').value as string

async function caretAtEnd(): Promise<void> {
  ok(dir, 'run', 'focus-note')
  const at = content().indexOf('End.')
  ok(dir, 'select', String(at), String(at))
  const boxes = `document.querySelectorAll('.note[data-focused="true"] .cm-checkbox').length`
  await until(() => ok(dir, 'eval', boxes).value, (n) => n === 2)
}

describe('a task’s done day (third audit, editor 19)', () => {
  it('is written when its box is ticked', async () => {
    await caretAtEnd()
    ok(dir, 'click', box(1))
    const ticked = await until(content, (text) => text.startsWith('- [x]'), 10_000).catch(content)
    expect(ticked.split('\n')[0]).toBe(`- [x] Highest ⏫ priority ✅ ${today()}`)
  })

  it('is taken off when its box is unticked', async () => {
    await caretAtEnd()
    ok(dir, 'click', box(2))
    const unticked = await until(content, (text) => text.includes('- [ ] Done task'), 10_000).catch(content)
    expect(unticked.split('\n')[1]).toBe('- [ ] Done task')
  })
})
