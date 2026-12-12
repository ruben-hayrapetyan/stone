/**
 * The Start page lists today's notes as the tree orders names, numbers by their value (PROGRESS.md decision 330).
 * It compared them letter by letter, so `Standup 10` came before `Standup 2`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const now = new Date()
const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

beforeAll(() => {
  writeVault(vault, {
    'Standup 10.md': `---\ndate: ${today}\n---\n# Standup 10\n`,
    'Standup 2.md': `---\ndate: ${today}\n---\n# Standup 2\n`
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const todayTitles = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.start__section[data-section="today"] .start__title')].map((t) => t.textContent)`)
    .value as string[]

describe('the Start page’s notes for today (decision 330)', () => {
  it('come with their numbers in counting order', async () => {
    for (const tab of ok(dir, 'state').panes[0].tabs as { id: string }[]) ok(dir, 'call', 'closeTab', '0', JSON.stringify(tab.id))
    expect(await until(todayTitles, (titles) => titles.length === 2, 15_000)).toEqual(['Standup 2', 'Standup 10'])
  })
})
