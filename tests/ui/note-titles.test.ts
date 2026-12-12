/**
 * A note's title comes from its first top heading outside code (PROGRESS.md decision 246). The index read every
 * line, so a shell comment in a code block at the top of a note became the title a query lists it by.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const BOARD = '# Board\n\n```stone\nfrom: Guides\n```\n\nEnd.\n'

beforeAll(() => {
  writeVault(vault, {
    'Guides/Setup.md': '```bash\n# install deps\nnpm i\n```\n\n# Setup guide\n',
    'Board.md': BOARD
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Board.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const listed = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.embedq__row .embedq__label')].map((label) => label.textContent.trim())`)
    .value as string[]

describe('a note listed by a query (decision 246)', () => {
  it('goes by its first top heading outside code', async () => {
    ok(dir, 'run', 'focus-note')
    ok(dir, 'select', String(BOARD.length), String(BOARD.length))
    expect(await until(listed, (titles) => titles.length > 0, 15_000)).toEqual(['Setup guide'])
  })
})
