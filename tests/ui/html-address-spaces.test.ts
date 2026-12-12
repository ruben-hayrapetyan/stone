/**
 * An imported page's picture with a space in its name shows (PROGRESS.md decision 353). The page wrote
 * `<img src="My Photo.png">`, and it came in as `![](My Photo.png)`, which markdown does not read as a picture, so
 * the note showed the text and the import never pointed it at the copied file.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-html-address-spaces-'))

beforeAll(() => {
  const page = '<html><body><p><img src="My Photo.png" alt="Beach"></p></body></html>'
  fs.writeFileSync(path.join(from, 'Trip.html'), page)
  fs.writeFileSync(path.join(from, 'My Photo.png'), 'beach bytes')
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an imported page’s picture with a space in its name (decision 353)', () => {
  it('shows the file that came with it', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    expect(note).toBe('![Beach](/Attachments/My%20Photo.png)\n')
    expect(fs.readFileSync(path.join(vault, 'Attachments', 'My Photo.png'), 'utf8')).toBe('beach bytes')
  })
})
