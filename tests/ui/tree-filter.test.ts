/**
 * Filtering the tree (PROGRESS.md decision 187). A filter lists its matches
 * flat, but a match did not say where it was, so notes of one name in two
 * folders read the same; and the list stopped at 100 without saying so.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const BULK = Object.fromEntries(Array.from({ length: 120 }, (_, i) => [`Bulk/Entry ${i}.md`, `# Entry ${i}\n`]))

beforeAll(() => {
  writeVault(vault, {
    ...BULK,
    'Lines.md': '# Lines\n',
    'Plans/Lines.md': '# Lines\n',
    'Archive/Lines.md': '# Lines\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const shownRows = (): string[][] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.sidebar__list .treerow')].filter((row) => row.checkVisibility()).map((row) => [
    row.querySelector('.treerow__label').textContent,
    row.querySelector('.treerow__where')?.textContent ?? ''
  ])`).value as string[][]
const moreText = (): string => ok(dir, 'eval', `document.querySelector('.sidebar__more')?.textContent ?? ''`).value as string

async function filterBy(text: string): Promise<void> {
  ok(dir, 'click', 'label=Search notes')
  ok(dir, 'press', 'Mod+A')
  ok(dir, 'type', text)
}

describe('filtering the tree (decision 187)', () => {
  it('says which folder each match is in', async () => {
    await filterBy('lines')
    await until(shownRows, (rows) => rows.length === 3)
    expect(shownRows().sort()).toEqual([
      ['Lines', ''],
      ['Lines', 'Archive'],
      ['Lines', 'Plans']
    ])
  })

  it('says when there are more matches than it lists', async () => {
    await filterBy('entry')
    await until(shownRows, (rows) => rows.length === 100)
    expect(moreText()).toBe('100 of 120 notes shown. Type more to narrow them down.')
    await filterBy('entry 11')
    await until(shownRows, (rows) => rows.length === 11)
    expect(moreText()).toBe('')
  })
})
