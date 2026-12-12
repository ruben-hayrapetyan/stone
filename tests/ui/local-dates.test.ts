/**
 * Days named by the local clock (PROGRESS.md decision 193). A vault's export
 * folder and the day a view gives a note's edit took the date in UTC, so in an
 * evening west of Greenwich the export was named for tomorrow and a note edited
 * a minute ago read "Tomorrow". Stone runs here in a zone whose date differs
 * from UTC's right now, since the Linux box keeps UTC and would hide it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

// Twelve hours behind UTC in its morning, fourteen ahead in its afternoon: either way another date.
const ZONE = new Date().getUTCHours() < 12 ? 'Etc/GMT+12' : 'Pacific/Kiritimati'
const localToday = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: ZONE }).format(new Date())

const { dir, vault } = newSession()
const exportTo = path.join(path.dirname(vault), 'exported')

beforeAll(() => {
  process.env.TZ = ZONE
  writeVault(vault, { 'Fresh.md': 'Written just now.\n' })
  fs.mkdirSync(exportTo, { recursive: true })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('days named by the local clock (decision 193)', () => {
  it('names an export folder for today where Stone runs', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify([exportTo]))
    ok(dir, 'run', 'export-vault')
    await until(() => fs.readdirSync(exportTo), (names) => names.length === 1, 10_000)
    expect(fs.readdirSync(exportTo)).toEqual([`${path.basename(vault)} ${localToday()}`])
  })

  it('says a note edited a moment ago was edited today', async () => {
    ok(dir, 'call', 'saveView', JSON.stringify({ id: 'recent', name: 'Recent', icon: '', kind: 'list', source: 'notes', folder: '', filters: [], sorts: [], groupBy: null, columns: [] }))
    ok(dir, 'run', 'view-views')
    const dates = (): string[] => ok(dir, 'eval', "[...document.querySelectorAll('.dblist__date')].map((d) => d.textContent)").value as string[]
    await until(dates, (shown) => shown.length > 0)
    expect(new Set(dates())).toEqual(new Set(['Today']))
  })
})
