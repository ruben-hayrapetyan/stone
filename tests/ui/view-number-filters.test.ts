/**
 * A query's `before` and `after` compare numbers as numbers (PROGRESS.md decision 314). `price before 20` listed the
 * 100-pound lamp, as "100" comes before "20" as text.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Shop/Lamp.md': '---\nprice: 100\n---\n# Lamp\n',
    'Shop/Mug.md': '---\nprice: 8\n---\n# Mug\n',
    'Shop/Book.md': '---\nprice: 15\n---\n# Book\n',
    'Cheap.md': '# Cheap\n\n```stone\nfrom: Shop\nwhere: price before 20\nsort: price asc\n```\n\nEnd.\n'
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Cheap.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const listed = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.embedq__row .embedq__label')].map((label) => label.textContent.trim())`)
    .value as string[]

describe('a query of the things under a price (decision 314)', () => {
  it('lists those under it, by the number', async () => {
    const rows = await until(listed, (names) => names.length > 0, 15_000)
    expect(rows).toEqual(['Mug', 'Book'])
  })
})
