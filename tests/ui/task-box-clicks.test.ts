/**
 * What a click on a task's box does in the editor (PROGRESS.md decision 556, the third audit's editor 18). A
 * right-click ticked it and opened no menu, and on a repeating task wrote the next one too; a click on a cancelled
 * task's box marked it done, where Obsidian and Obsidian Tasks send it back to to do.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plain.md':
      '- [ ] Something 🔁 every week 📅 2026-12-01\n- [-] Dropped idea 📅 2026-11-01\n- [ ] Ticked\n\nEnd.\n'
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Plain.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const content = (): string => ok(dir, 'doc').content as string
const box = (n: number): string => `css=.note[data-focused="true"] .cm-line:nth-child(${n}) .cm-checkbox`

async function caretAtEnd(): Promise<void> {
  ok(dir, 'run', 'focus-note')
  const at = content().indexOf('End.')
  ok(dir, 'select', String(at), String(at))
  const boxes = `document.querySelectorAll('.note[data-focused="true"] .cm-checkbox').length`
  await until(() => ok(dir, 'eval', boxes).value, (n) => n === 3)
}

describe('a click on a task’s box (third audit, editor 18)', () => {
  it('does not change the note when it is a right-click', async () => {
    await caretAtEnd()
    const before = content()
    ok(dir, 'click', '--right', box(1))
    ok(dir, 'press', 'Escape')
    await new Promise((done) => setTimeout(done, 800))
    expect(content()).toBe(before)
  })

  it('sends a cancelled task back to to do', async () => {
    await caretAtEnd()
    ok(dir, 'click', box(2))
    const sent = await until(content, (text) => !text.includes('- [-]'), 10_000).catch(content)
    expect(sent.split('\n')[1]).toBe('- [ ] Dropped idea 📅 2026-11-01')
  })

  it('still ticks an open task with the main button', async () => {
    await caretAtEnd()
    ok(dir, 'click', box(3))
    expect(await until(content, (text) => text.includes('- [x] Ticked'), 10_000)).toContain('- [x] Ticked')
  })
})
