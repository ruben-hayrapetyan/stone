/**
 * The Links panel lists the notes a note links to (PROGRESS.md decision 606, the third audit's files-search 12). Its
 * command said "Show links to and from this note", and it listed only the links to it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '# Plan\n\nThe plan.\n',
    'Site.md': '# Site\n\nThe site.\n',
    'Hub.md': '# Hub\n\nSee [[Site]] and [the plan](Plan.md), and [[Site#Pages]].\n\nLater: [[Ideas]].\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The heading over the links from the note, then the name on each row under it. */
const outgoing = (): string[] =>
  ok(
    dir,
    'eval',
    `(() => {
      const found = []
      let inside = false
      for (const el of document.querySelectorAll('.panel__section, .panelrow b')) {
        if (el.classList.contains('panel__section')) inside = /from this note/.test(el.textContent)
        if (inside) found.push(el.textContent)
      }
      return found
    })()`
  ).value as string[]
const active = (): string => ok(dir, 'doc').relPath as string
const row = (name: string): string => `css=.inspector__scroll >> text=${name}`

async function showLinksOf(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(active, (rel) => rel === relPath)
  ok(dir, 'run', 'show-links')
}

describe('the Links panel (third audit, files-search 12)', () => {
  it('lists the notes the note links to, each once, and those not written yet', async () => {
    await showLinksOf('Hub.md')
    expect(await until(outgoing, (shown) => shown.length === 4, 10_000).catch(outgoing)).toEqual([
      '3 links from this note',
      'Site',
      'Plan',
      'Ideas'
    ])
  })

  it('opens a note it lists', async () => {
    await showLinksOf('Hub.md')
    await until(outgoing, (shown) => shown.length === 4, 10_000)
    ok(dir, 'click', row('Site'))
    expect(await until(active, (rel) => rel === 'Site.md', 5000).catch(active)).toBe('Site.md')
  })

  it('makes a note it lists that is not written yet, as following the link would', async () => {
    await showLinksOf('Hub.md')
    await until(outgoing, (shown) => shown.length === 4, 10_000)
    ok(dir, 'click', row('Ideas'))
    expect(await until(active, (rel) => rel === 'Ideas.md', 5000).catch(active)).toBe('Ideas.md')
    expect(fs.existsSync(path.join(vault, 'Ideas.md'))).toBe(true)
  })
})
