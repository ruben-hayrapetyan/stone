/**
 * A query's tag filter takes a tag as a note writes it (PROGRESS.md decision 420). `where: tag is #work` listed no
 * note, while search's `tag:#work` found them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '# Plan\n\nFor #work.\n',
    'Garden.md': '# Garden\n\nFor #home.\n',
    'Report.md': '---\ntags: [work]\n---\n# Report\n',
    'Work.md': '# Work\n\n```stone\nwhere: tag is #work\nsort: title asc\n```\n\nEnd.\n'
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Work.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const listed = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.embedq__row .embedq__label')].map((label) => label.textContent.trim())`)
    .value as string[]

describe('a query of the notes with a tag typed with its # (decision 420)', () => {
  it('lists the notes with that tag', async () => {
    const rows = await until(listed, (names) => names.length > 0, 15_000)
    expect(rows).toEqual(['Plan', 'Report'])
  })
})
