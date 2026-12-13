/**
 * A Notion import goes on past a link whose path does not decode (PROGRESS.md decision 265). The import turns each
 * link to an exported page into a wikilink by decoding its path; `[the deal](50%off.md)` holds a `%` that starts
 * no escape, the decoding threw, and the import stopped there with "URI malformed", having written only the pages
 * before it. Such a `%` is now taken as written, so the link names the page `50%off` (decision 483).
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'export')
const PLAN = 'Plan 0123456789abcdef0123456789abcdef'
const SALE = 'Sale fedcba9876543210fedcba9876543210'

beforeAll(() => {
  writeVault(exported, {
    [`${PLAN}.md`]: `# Plan\n\nSee [Sale](${SALE.replace(/ /g, '%20')}.md) and [the deal](50%off.md).\n`,
    [`${SALE}.md`]: '# Sale\n\nBig.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a Notion import with a link that does not decode (decision 265)', () => {
  it('imports every page, and reads that link with its % as written', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    const result = ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(2)
    const imported = path.join(vault, 'Imported')
    expect(fs.readdirSync(imported).sort()).toEqual(['Plan.md', 'Sale.md'])
    // By path to where the page went since decision 349.
    const plan = fs.readFileSync(path.join(imported, 'Plan.md'), 'utf8')
    expect(plan).toBe('See [[Imported/Sale|Sale]] and [[50%off|the deal]].\n\n')
  })
})
