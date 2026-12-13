/**
 * A board grouped by a date names its columns by the day (PROGRESS.md decision 422). YAML reads `due: 2026-01-15` as
 * a date, and the board named its column "Thu Jan 15 2026 …".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Jobs/Paint.md': '---\ndue: 2026-01-15\n---\n\nThe fence.\n',
    'Jobs/Mow.md': '---\ndue: 2026-01-15\n---\n\nThe lawn.\n',
    'Jobs/Rake.md': '---\ndue: 2026-02-01\n---\n\nThe leaves.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const view = JSON.stringify({
  id: 'jobs',
  name: 'Jobs',
  icon: '',
  kind: 'board',
  source: 'notes',
  folder: 'Jobs',
  filters: [],
  sorts: [],
  groupBy: 'due',
  columns: []
})

const headings = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.board__head .eyebrow')].map((head) => head.textContent.trim())`)
    .value as string[]

describe('a board grouped by a date (decision 422)', () => {
  it('names each column by its day', async () => {
    ok(dir, 'call', 'saveView', view)
    ok(dir, 'run', 'view-views')
    const columns = await until(headings, (names) => names.length > 0, 15_000)
    expect(columns).toEqual(['2026-01-15', '2026-02-01'])
  })
})
