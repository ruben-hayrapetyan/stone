/**
 * Completing a repeating Obsidian Tasks task leaves the next one in that syntax, `📅`, which Obsidian Tasks
 * reads (PROGRESS.md decision 305). The next one was written `@2026-02-28`, which it does not.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const iso = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const today = iso(new Date())

beforeAll(() => {
  writeVault(vault, { 'Bills.md': `# Bills\n\n- [ ] Pay the rent 🔁 every month 📅 ${today}\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

function closeEverything(): void {
  const tabs = (): { id: string }[] => ok(dir, 'state').panes[0].tabs
  for (const tab of tabs()) ok(dir, 'call', 'closeTab', '0', JSON.stringify(tab.id))
}

describe('completing a repeating Obsidian Tasks task (decision 305)', () => {
  it('leaves the next one due in the same syntax', async () => {
    closeEverything()
    const box = 'document.querySelector(\'.start__section[data-section="today"] .task__box\') !== null'
    await until(() => ok(dir, 'eval', box).value as boolean, (shown) => shown, 15_000)
    ok(dir, 'click', 'css=.start__section[data-section="today"] .task__box')
    const read = (): string => fs.readFileSync(path.join(vault, 'Bills.md'), 'utf8')
    const content = await until(read, (text) => text.includes('[x]'))
    expect(content).toContain(`- [x] Pay the rent 🔁 every month 📅 ${today}`)
    expect(content).toMatch(/^- \[ \] Pay the rent 🔁 every month 📅 \d{4}-\d{2}-\d{2}$/m)
  })
})
