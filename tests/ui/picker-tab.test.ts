/**
 * Tab in the palette, Go to file and the theme picker leaves the keys in the field, where Escape, the arrows and
 * Enter work (PROGRESS.md decision 630, the fourth audit's settings-keys 4). Tab put them on the first row, a button,
 * where Escape left the picker open, the arrows did nothing and Enter ran that row. VS Code's quick pick closes on
 * Escape and keeps its arrows wherever the keys are in it; its rows are not Tab stops, and Stone's no longer are.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n', 'Other.md': '# Other\n', 'Third.md': '# Third\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const dialogs = (): string[] =>
  evalIn(`[...document.querySelectorAll('[role="dialog"]')].map((d) => d.getAttribute('aria-label') ?? '')`)
const keysOn = (): string => evalIn(`document.activeElement?.className ?? ''`)
const rows = `[...document.querySelectorAll('[role="dialog"] .palette__row')]`
const activeRow = (): number => evalIn(`${rows}.findIndex((r) => r.dataset.active === 'true')`)

async function tabThenUse(open: () => void, name: string): Promise<void> {
  open()
  await until(dialogs, (open) => open.includes(name))
  ok(dir, 'press', 'Tab')
  expect(keysOn()).toContain('palette__input')
  const before = activeRow()
  ok(dir, 'press', 'ArrowDown')
  await until(activeRow, (row) => row === before + 1)
  ok(dir, 'press', 'Escape')
  await until(dialogs, (open) => !open.includes(name))
}

describe('Tab in a picker (decision 630)', () => {
  beforeAll(async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
    await until(() => ok(dir, 'state').activeRelPath, (open) => open === 'Home.md')
  })

  it('leaves the keys in the palette’s field, whose arrows and Escape work', async () => {
    await tabThenUse(() => ok(dir, 'run', 'palette'), 'Command palette')
  })

  it('leaves them in Go to file’s field', async () => {
    await tabThenUse(() => ok(dir, 'press', 'Mod+P'), 'Go to file')
  })

  it('leaves them in the theme picker’s field', async () => {
    await tabThenUse(() => ok(dir, 'run', 'choose-theme'), 'Choose a theme')
  })
})
