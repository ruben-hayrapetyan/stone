/**
 * Export the whole vault copies the pictures and other files the notes show, not only the notes (PROGRESS.md
 * decision 213). A note's embedded picture was left out, so the exported note showed nothing where it was.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-vault-export-'))

beforeAll(() => {
  writeVault(vault, {
    'Note.md': 'A picture:\n\n![[pic.png]]\n',
    'Attachments/pic.png': 'png bytes',
    'Board.canvas': '{"nodes":[],"edges":[]}'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('Export the whole vault (decision 213)', () => {
  it('copies the pictures and canvases with the notes, and says so', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify([out]))
    ok(dir, 'run', 'export-vault')
    const exported = await until(() => fs.readdirSync(out), (names) => names.length === 1)
    const folder = path.join(out, exported[0])
    await until(() => fs.existsSync(path.join(folder, 'Board.canvas')), Boolean)
    expect(fs.readFileSync(path.join(folder, 'Attachments', 'pic.png'), 'utf8')).toBe('png bytes')
    expect(fs.existsSync(path.join(folder, 'Note.md'))).toBe(true)
    const toasts = await until(() => JSON.stringify(ok(dir, 'state', 'toasts')), (text) => text.includes('exported to'))
    const notes = (fs.readdirSync(folder, { recursive: true }) as string[]).filter((name) => name.endsWith('.md')).length
    expect(toasts).toContain(`${notes} notes and 2 other files exported to`)
  })
})
