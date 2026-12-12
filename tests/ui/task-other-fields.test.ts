/**
 * A task listed by Stone shows its words without the Obsidian Tasks fields Stone does not use (PROGRESS.md decision
 * 310). The start page listed "Pay the rent ➕ 2026-12-01 🆔 rent".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const iso = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const today = iso(new Date())

beforeAll(() => {
  writeVault(vault, { 'Bills.md': `# Bills\n\n- [ ] Pay the rent ➕ 2026-12-01 🆔 rent 📅 ${today}\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

function closeEverything(): void {
  const tabs = (): { id: string }[] => ok(dir, 'state').panes[0].tabs
  for (const tab of tabs()) ok(dir, 'call', 'closeTab', '0', JSON.stringify(tab.id))
}

describe('a task with Obsidian Tasks fields Stone does not use (decision 310)', () => {
  it('is listed by its words alone', async () => {
    closeEverything()
    const text = `[...document.querySelectorAll('.start__section[data-section="today"] .task__text')].map((el) => el.innerText.trim())`
    const shown = await until(() => ok(dir, 'eval', text).value as string[], (rows) => rows.length === 1, 15_000)
    expect(shown).toEqual(['Pay the rent'])
  })
})
