/**
 * A note with a `%` that starts no escape in a link's path, `[the sale](50%off.md)`, stays in the vault (PROGRESS.md
 * decision 264). The index could not decode the path and gave up on the whole note: it was missing from the start,
 * and typing such a link into an open note took the note out of the sidebar as if it had been deleted. Such a `%`
 * is now taken as written, so the link leads to the note `50%off` (decision 483); clicking it did nothing.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Sales.md': '# Sales\n\nSee [the sale](50%off.md). #promo\n',
    'Notes.md': '# Notes\n\nPlans for the week.\n',
    '50%off.md': '# 50%off\n\nThe deal.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const indexed = (): string[] => (ok(dir, 'state', 'notes').notes as { relPath: string }[]).map((note) => note.relPath).sort()

describe('a link whose path does not decode (decision 264)', () => {
  it('leaves its note in the vault when it opens', async () => {
    expect(await until(indexed, (notes) => notes.includes('Notes.md'), 5000)).toContain('Sales.md')
  })

  it('leaves the note in the vault when it is typed and saved', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Notes.md'))
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath as string, (active) => active === 'Notes.md')
    ok(dir, 'click', 'has=Plans for the week')
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' See [the sale](50%off.md).')
    await until(() => ok(dir, 'doc').dirty as boolean, (dirty) => !dirty, 10_000)
    expect(fs.readFileSync(path.join(vault, 'Notes.md'), 'utf8')).toContain('See [the sale](50%off.md).')
    // A removal would arrive with the save; a second's grace lets a late one land before the list is read.
    ok(dir, 'eval', 'new Promise((done) => setTimeout(() => done(true), 1000))')
    expect(indexed()).toContain('Notes.md')
  })
})

describe('a link with a stray % in its path (decision 483)', () => {
  it('is followed to the note it names', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Sales.md'))
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath as string, (active) => active === 'Sales.md')
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', 'css=.note[data-focused="true"] [data-href="50%off.md"]')
    const active = await until(
      () => ok(dir, 'state', 'activeRelPath').activeRelPath as string,
      (relPath) => relPath === '50%off.md',
      5000
    )
    expect(active).toBe('50%off.md')
  })
})
