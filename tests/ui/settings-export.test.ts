/**
 * Settings' "Export the vault" does what the command does (PROGRESS.md decision 572). It called the exporter itself, so
 * the typing not yet written was left out of the copy (decision 463), a file it could not copy went unsaid (decision
 * 477), and nothing showed it running.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-settings-export-'))
const locked = path.join(vault, 'Attachments', 'locked.png')

beforeAll(() => {
  writeVault(vault, { 'Exported.md': '# Exported\n\nFirst line.\n', 'Attachments/locked.png': 'png bytes' })
  fs.chmodSync(locked, 0o000)
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.chmodSync(locked, 0o644)
  fs.rmSync(out, { recursive: true, force: true })
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const toasts = (): string[] =>
  evalIn<string[]>("[...document.querySelectorAll('.toast')].map((toast) => toast.innerText)")

describe('exporting the vault from Settings (decision 572)', () => {
  it('holds the typing not yet written, and names the file it could not copy', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Exported.md'))
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === 'Exported.md')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'type', ' Typed before the export.')
    ok(dir, 'press', 'Mod+,')
    evalIn(`(() => {
      const row = [...document.querySelectorAll('.modal--settings .row')]
        .find((row) => row.querySelector('b')?.textContent === 'Export the vault')
      const button = row.querySelector('button')
      button.dataset.scenario = 'export-vault'
      button.scrollIntoView()
    })()`)
    ok(dir, 'dialogs', '--answer', JSON.stringify([out]))
    ok(dir, 'click', 'css=[data-scenario="export-vault"]')
    const done = await until(toasts, (found) => found.some((text) => text.includes('exported to')), 15_000)
    expect(done.find((text) => text.includes('exported to'))).toContain('could not be copied: Attachments/locked.png.')
    const [exported] = fs.readdirSync(out)
    expect(fs.readFileSync(path.join(out, exported, 'Exported.md'), 'utf8')).toContain('Typed before the export.')
  })
})
