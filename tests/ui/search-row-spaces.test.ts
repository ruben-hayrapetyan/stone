/**
 * Search rows keep a line's spaces (PROGRESS.md decision 591, the third audit's files-search 14). A search for two
 * spaces listed `Two  spaces here` with one space and a thin mark, and an indented line's matches with nothing marked,
 * as the row's leading spaces were not shown.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Spaces.md': '# Spaces\n\nTwo  spaces here.\n\n```python\ndef f():\n    return 1\n```\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Row {
  shown: string
  marked: string[]
}

const rows = (): Row[] =>
  ok(
    dir,
    'eval',
    `[...document.querySelectorAll('.searchview .hit__text')].map((text) => ({
      shown: text.innerText,
      marked: [...text.querySelectorAll('mark')].map((mark) => mark.textContent)
    }))`
  ).value as Row[]

describe('search rows for two spaces (third audit, files-search 14)', () => {
  it('show the spaces as written, and mark the ones found, in the words and in the indentation', async () => {
    ok(dir, 'run', 'search')
    ok(dir, 'type', '  ')
    const found = await until(rows, (list) => list.length >= 3, 10_000)
    expect(found[0]).toEqual({ shown: 'Two  spaces here.', marked: ['  '] })
    expect(found.slice(1)).toEqual([
      { shown: '    return 1', marked: ['  '] },
      { shown: '  return 1', marked: ['  '] }
    ])
  })
})
