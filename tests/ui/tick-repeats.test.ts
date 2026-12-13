/**
 * A repeating task ticked done in the note leaves the next one (PROGRESS.md decision 494). Its box and Mod+Enter set
 * the status alone, so ticking it where it was written ended its series; only the task list left the next one.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Home.md': ['# Home', '', '- [ ] water 🔁 every week 📅 2026-12-14', ''].join('\n'),
    'Body.md': ['# Body', '', '- [/] stretch 🔁 every day 📅 2026-12-14', ''].join('\n')
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const content = (): string => (ok(dir, 'doc') as { content: string }).content
const PANE = '.note[data-focused="true"] .cm-content'

describe('a repeating task ticked in the note (decision 494)', () => {
  it('leaves the next one above it when its box is ticked', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Home.md'))
    await until(() => ok(dir, 'eval', `document.querySelectorAll('${PANE} .cm-checkbox').length`).value, (n) => n === 1)
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', `css=${PANE} .cm-checkbox`)
    expect(await until(content, (text) => text.includes('- [x]'), 5000)).toContain(
      '- [ ] water 🔁 every week 📅 2026-12-21\n- [x] water 🔁 every week 📅 2026-12-14'
    )
  })

  it('leaves the next one when Mod+Enter makes it done', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Body.md'))
    await until(content, (text) => text.includes('stretch'))
    ok(dir, 'select', String(content().indexOf('stretch')))
    ok(dir, 'press', 'Mod+Enter')
    expect(await until(content, (text) => text.includes('- [x]'), 5000)).toContain(
      '- [ ] stretch 🔁 every day 📅 2026-12-15\n- [x] stretch 🔁 every day 📅 2026-12-14'
    )
  })
})
