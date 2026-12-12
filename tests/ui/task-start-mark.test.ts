/**
 * A task with an Obsidian Tasks start day, `🛫`, is listed by its words alone (PROGRESS.md decision 308). The list
 * showed "Start the garden �": half of the mark was left in its text.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const iso = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const today = iso(new Date())

beforeAll(() => {
  writeVault(vault, { 'Garden.md': `# Garden\n\n- [ ] Start the garden 🛫 ${today}\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

function closeEverything(): void {
  const tabs = (): { id: string }[] => ok(dir, 'state').panes[0].tabs
  for (const tab of tabs()) ok(dir, 'call', 'closeTab', '0', JSON.stringify(tab.id))
}

describe('a task with a start day (decision 308)', () => {
  it('is listed by its words alone', async () => {
    closeEverything()
    const text = `[...document.querySelectorAll('.start__section[data-section="today"] .task__text')].map((el) => el.innerText.trim())`
    const shown = await until(() => ok(dir, 'eval', text).value as string[], (rows) => rows.length === 1, 15_000)
    expect(shown).toEqual(['Start the garden'])
  })
})
