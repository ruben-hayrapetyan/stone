/**
 * A line that ends in two spaces or a backslash breaks there in the exported page (PROGRESS.md decision 303). The
 * page ran the lines together and printed the backslash.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-hard-breaks-'))

beforeAll(() => {
  writeVault(vault, { 'Address.md': '12 High Street  \nSpringfield\\\nUnited Kingdom\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('a hard line break in an exported page (decision 303)', () => {
  it('breaks the line, after two spaces and after a backslash', () => {
    const file = path.join(out, 'Address.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Address.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body).toContain('<p>12 High Street<br />\nSpringfield<br />\nUnited Kingdom</p>')
  })
})
