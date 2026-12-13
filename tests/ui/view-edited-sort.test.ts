/**
 * A query sorted by when notes were edited lists them in the order they were edited (PROGRESS.md decision 421).
 * `sort: edited asc` compared only the day, so three notes edited on one day kept the vault's order, newest first.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Log/Alpha.md': '# Alpha\n',
    'Log/Beta.md': '# Beta\n',
    'Log/Gamma.md': '# Gamma\n',
    'Recent.md': '# Recent\n\n```stone\nfrom: Log\nsort: edited asc\n```\n\nEnd.\n'
  })
  const editedAt = (name: string, hour: number): void => {
    const time = new Date(2026, 11, 1, hour)
    fs.utimesSync(path.join(vault, 'Log', `${name}.md`), time, time)
  }
  editedAt('Alpha', 9)
  editedAt('Beta', 17)
  editedAt('Gamma', 12)
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Recent.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const listed = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.embedq__row .embedq__label')].map((label) => label.textContent.trim())`)
    .value as string[]

describe('a query of the notes in the order they were edited (decision 421)', () => {
  it('lists the notes of one day from the first edited', async () => {
    const rows = await until(listed, (names) => names.length === 3, 15_000)
    expect(rows).toEqual(['Alpha', 'Gamma', 'Beta'])
  })
})
