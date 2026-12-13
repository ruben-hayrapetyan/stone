/**
 * An import stays inside the vault (PROGRESS.md decision 447). An import copies the export's pictures into the
 * attachments folder, which a vault's own settings can name, and wrote them wherever the name led: a vault whose
 * settings said `../Outside` had the import make that folder beside the vault and fill it. A picture pasted into a
 * note was already held inside the vault, and a task added to the inbox is since decision 438.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'export')
const outside = path.join(path.dirname(vault), 'Outside')

beforeAll(() => {
  writeVault(exported, { 'Trip.md': '# Trip\n\n![map](map.png)\n', 'map.png': 'png' })
  const settings = JSON.stringify({ attachmentsFolder: '../Outside' })
  writeVault(vault, { 'Home.md': '# Home\n', '.stone/settings.json': settings })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('an import into a vault whose attachments folder is named outside it (decision 447)', () => {
  it('is refused, and makes nothing outside the vault', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    const result = ctl(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')")
    expect(JSON.stringify(result)).toMatch(/outside the vault/)
    expect(fs.existsSync(outside)).toBe(false)
  })
})
