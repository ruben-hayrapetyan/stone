/**
 * A query of nothing but spaces searches, as in VS Code (PROGRESS.md decision 496): two spaces typed into the search
 * view listed nothing, and Replace all could not make them one.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Typo.md': '# Typo\n\nShip  it,  then rest.\n', 'Clean.md': '# Clean\n\nShip it.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const notes = (): string[] => evalIn("[...document.querySelectorAll('.hit__head b')].map((name) => name.textContent)")
const read = (): string => fs.readFileSync(path.join(vault, 'Typo.md'), 'utf8')

describe('a query of nothing but spaces (decision 496)', () => {
  it('lists the notes holding those spaces', async () => {
    ok(dir, 'run', 'search')
    await until(() => evalIn<boolean>("document.querySelector('.searchview input') !== null"), Boolean)
    ok(dir, 'click', 'css=.searchview input')
    ok(dir, 'type', '  ')
    expect(await until(notes, (shown) => shown.length > 0, 5000)).toEqual(['Typo'])
  })

  it('makes them one space with Replace all', async () => {
    ok(dir, 'click', 'css=[data-tip="Replace across the vault"]')
    ok(dir, 'click', 'css=.searchview__replace input')
    ok(dir, 'type', ' ')
    ok(dir, 'click', 'css=.searchview__replace >> text=Replace all')
    ok(dir, 'click', 'css=.searchview__replace >> text=Replace them')
    expect(await until(read, (text) => !text.includes('  '), 5000)).toBe('# Typo\n\nShip it, then rest.\n')
  })
})
