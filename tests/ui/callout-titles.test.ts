/**
 * A callout's title with bold in it is exported as it reads in the note, without its stars (PROGRESS.md decision
 * 307). The page printed `**The main point**`.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-callout-titles-'))

beforeAll(() => {
  writeVault(vault, { 'Brief.md': '# Brief\n\n> [!info] The **main** point\n> Ship on Friday.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('a callout’s title in an exported page (decision 307)', () => {
  it('is bold throughout, with no stars printed', () => {
    const file = path.join(out, 'Brief.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Brief.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body).toContain('<p><strong>The <strong>main</strong> point</strong></p>')
    expect(body).not.toContain('**')
  })
})
