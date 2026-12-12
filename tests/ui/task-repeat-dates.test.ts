/**
 * Ticking off a repeating task with a due and a scheduled day leaves the next one scheduled as many days before
 * its due day (PROGRESS.md decision 306). The scheduled day stayed where it was.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const iso = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const today = iso(new Date())
const yesterday = iso(new Date(Date.now() - 86_400_000))

beforeAll(() => {
  writeVault(vault, { 'Bills.md': `# Bills\n\n- [ ] Pay the rent @${today} ~${yesterday} &weekly\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

function closeEverything(): void {
  const tabs = (): { id: string }[] => ok(dir, 'state').panes[0].tabs
  for (const tab of tabs()) ok(dir, 'call', 'closeTab', '0', JSON.stringify(tab.id))
}

describe('ticking off a repeating task with two days (decision 306)', () => {
  it('moves the scheduled day with the due day', async () => {
    closeEverything()
    const box = 'document.querySelector(\'.start__section[data-section="today"] .task__box\') !== null'
    await until(() => ok(dir, 'eval', box).value as boolean, (shown) => shown, 15_000)
    ok(dir, 'click', 'css=.start__section[data-section="today"] .task__box')
    const read = (): string => fs.readFileSync(path.join(vault, 'Bills.md'), 'utf8')
    const content = await until(read, (text) => text.includes('[x]'))
    const inAWeek = (from: string): string => iso(new Date(new Date(`${from}T12:00:00`).getTime() + 7 * 86_400_000))
    expect(content).toContain(`- [ ] Pay the rent @${inAWeek(today)} ~${inAWeek(yesterday)} &weekly`)
  })
})
