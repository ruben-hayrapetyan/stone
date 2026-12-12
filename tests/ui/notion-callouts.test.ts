/**
 * A Notion callout comes in as a callout (PROGRESS.md decision 355). Notion's markdown export writes a callout as an
 * `<aside>` block, which Stone showed as the tags themselves around the text.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'export')

beforeAll(() => {
  writeVault(exported, {
    'Trip 0123456789abcdef0123456789abcdef.md': '# Trip\n\nBefore.\n\n<aside>\n💡 Pack light.\n\n</aside>\n\nAfter.\n'
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a Notion callout (decision 355)', () => {
  it('comes in as a callout', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    expect(note).toBe('Before.\n\n> [!note]\n> 💡 Pack light.\n\nAfter.\n\n')
  })
})
