/**
 * A board with nothing to group by heads its one column "All notes" (PROGRESS.md decision 426). It was headed "No
 * value", the heading of the column for notes without a value of the grouping property, so a board not yet grouped
 * said that every note lacked something.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Jobs/Paint.md': '---\nstatus: open\n---\n\nThe fence.\n',
    'Jobs/Mow.md': '# Mow\n\nThe lawn.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const view = (groupBy: string | null): string =>
  JSON.stringify({
    id: 'jobs',
    name: 'Jobs',
    icon: '',
    kind: 'board',
    source: 'notes',
    folder: 'Jobs',
    filters: [],
    sorts: [],
    groupBy,
    columns: []
  })

const headings = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.board__head .eyebrow')].map((head) => head.textContent.trim())`)
    .value as string[]

describe('a board (decision 426)', () => {
  it('heads its one column "All notes" with nothing to group by', async () => {
    ok(dir, 'call', 'saveView', view(null))
    ok(dir, 'run', 'view-views')
    expect(await until(headings, (names) => names.length > 0, 15_000)).toEqual(['All notes'])
  })

  it('still heads the column of notes without a value "No value" when grouped', async () => {
    ok(dir, 'call', 'saveView', view('status'))
    expect(await until(headings, (names) => names.length === 2, 15_000)).toEqual(['open', 'No value'])
  })
})
