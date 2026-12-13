/**
 * A note exported as HTML takes in no picture from outside the vault (PROGRESS.md decision 439). The export reads
 * each picture a note shows into the page, wherever its path led, so a note from someone else's vault holding
 * `![](../../Private/scan.png)` put a file from elsewhere on the disk into an export meant to be shared, though the
 * app itself refuses to show anything outside the vault.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-export-outside-'))
const outside = path.join(path.dirname(vault), 'outside.png')
/** Bytes no export would hold unless it read the file. */
const SECRET = Buffer.from('outside-the-vault-secret')

beforeAll(() => {
  fs.writeFileSync(outside, SECRET)
  writeVault(vault, {
    'Shown.md': '# Shown\n\n![inside](Attachments/inside.png)\n\n![outside](../outside.png)\n',
    'Attachments/inside.png': 'inside-the-vault'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
  fs.rmSync(outside, { force: true })
})

describe('pictures in a note exported as HTML (decision 439)', () => {
  it('takes in the vault’s own, and not one from outside it', () => {
    const file = path.join(out, 'Shown.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Shown.md')").value).toBe(file)
    const html = fs.readFileSync(file, 'utf8')
    expect(html).toContain(`data:image/png;base64,${Buffer.from('inside-the-vault').toString('base64')}`)
    expect(html).not.toContain(SECRET.toString('base64'))
  })
})
