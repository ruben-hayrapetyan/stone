/**
 * An address in angle brackets exports as a link, as the editor draws it (PROGRESS.md decision 332). The page
 * printed `<https://example.com>` with its brackets and linked nothing.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-angle-autolinks-'))

beforeAll(() => {
  const line = 'The spec: <https://spec.commonmark.org/0.31.2/#autolinks>, mail <me@example.com>.'
  writeVault(vault, { 'Reading.md': `${line}\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('an address in angle brackets in an exported page (decision 332)', () => {
  it('is a link without its brackets', () => {
    const file = path.join(out, 'Reading.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Reading.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    const url = 'https://spec.commonmark.org/0.31.2/#autolinks'
    expect(body).toContain(`<p>The spec: <a href="${url}">${url}</a>, mail me@example.com.</p>`)
  })
})
