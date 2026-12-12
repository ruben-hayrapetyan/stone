/**
 * An HTML page imported from a folder reads its spaces as a browser shows them (PROGRESS.md decision 338). A page's
 * source is indented, so its list items came in behind six spaces, which markdown reads as code.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-html-page-spaces-'))

beforeAll(() => {
  const page = [
    '<html>',
    '  <body>',
    '    <p>',
    '      Things to pack',
    '      for the trip:',
    '    </p>',
    '    <ul>',
    '      <li>Tent</li>',
    '      <li>Stove</li>',
    '    </ul>',
    '  </body>',
    '</html>'
  ].join('\n')
  fs.writeFileSync(path.join(from, 'Packing.html'), page)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an HTML page imported from a folder (decision 338)', () => {
  it('reads its spaces as a browser shows them, so its list stays a list', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    const result = ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(1)
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Packing.md'), 'utf8')
    expect(note).toBe('Things to pack for the trip:\n\n- Tent\n- Stove\n')
  })
})
