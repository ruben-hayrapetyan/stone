/**
 * Exporting the whole vault says which files it could not copy (PROGRESS.md decision 477). A file that could not be
 * copied, such as one Stone has no permission to read, was passed over so the rest still went, and the message after
 * counted only what was copied, so an export kept as a backup could lack a file with nothing said.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = path.join(dir, 'exports')
const locked = path.join(vault, 'Attachments', 'locked.png')

beforeAll(() => {
  writeVault(vault, { 'Note.md': '# Note\n', 'Attachments/open.png': 'open', 'Attachments/locked.png': 'locked' })
  fs.chmodSync(locked, 0o000)
  fs.mkdirSync(out, { recursive: true })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  fs.chmodSync(locked, 0o644)
  ctl(dir, 'quit')
})

const toasts = (): { tone: string; message: string }[] => ok(dir, 'state', 'toasts').toasts as never

describe('the whole vault exported with a file that cannot be copied (decision 477)', () => {
  it('copies the rest and names the one left out', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(out))
    ok(dir, 'run', 'export-vault')
    const said = await until(toasts, (all) => all.some((toast) => toast.message.includes('exported to')), 20_000)
    const exported = path.join(out, fs.readdirSync(out)[0])
    expect(fs.existsSync(path.join(exported, 'Attachments', 'open.png'))).toBe(true)
    expect(said.find((toast) => toast.message.includes('exported to'))?.message).toMatch(/locked\.png/)
  })
})
