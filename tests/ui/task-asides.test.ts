/**
 * A task whose code holds `%%` keeps its text in the app's task lists (PROGRESS.md decision 241). The index cut
 * asides from the raw line, so "Escape `%%` as `\%%`" read as one aside from the first `%%` to the last, and the
 * task was listed as "Escape ``".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const iso = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

beforeAll(() => {
  writeVault(vault, { 'Escapes.md': `# Escapes\n\n- [ ] Escape \`%%\` as \`\\%%\` 📅 ${iso(new Date())}\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const todayRows = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.start__section[data-section="today"] .task__text')].map((el) => el.innerText.trim())`)
    .value as string[]

describe('a task whose code holds %% (decision 241)', () => {
  it('is listed on the start page with its code whole', async () => {
    for (const tab of ok(dir, 'state').panes[0].tabs as { id: string }[]) ok(dir, 'call', 'closeTab', '0', JSON.stringify(tab.id))
    const rows = await until(todayRows, (found) => found.some((row) => row.startsWith('Escape')), 15_000)
    expect(rows.find((row) => row.startsWith('Escape'))).toMatch(/^Escape `?%%`? as `?\\%%`?$/)
  })
})
