/**
 * A copy of a note holds what was just typed in it (PROGRESS.md decision 463). Duplicate note and Export the whole
 * vault copied the notes as last saved, and typing waits 900 ms, longer when a save is being retried, before it is
 * written, so the words typed just before were left out of the copy, which Duplicate then opened.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-unsaved-copies-'))

beforeAll(() => {
  writeVault(vault, { 'Source.md': '# Source\n\nFirst line.\n', 'Exported.md': '# Exported\n\nFirst line.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

async function typeAtEnd(relPath: string, words: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === relPath)
  ok(dir, 'click', 'css=.cm-content')
  ok(dir, 'press', KEYS.docEnd)
  ok(dir, 'type', words)
}

describe('a copy of a note made right after typing in it (decision 463)', () => {
  it('holds the typing, made by Duplicate note', async () => {
    await typeAtEnd('Source.md', 'Typed just now.')
    ok(dir, 'run', 'duplicate-note')
    const copy = path.join(vault, 'Source copy.md')
    await until(() => fs.existsSync(copy), Boolean)
    expect(fs.readFileSync(copy, 'utf8')).toContain('Typed just now.')
  })

  it('holds the typing, made by Export the whole vault', async () => {
    await typeAtEnd('Exported.md', 'Typed before the export.')
    ok(dir, 'dialogs', '--answer', JSON.stringify([out]))
    ok(dir, 'run', 'export-vault')
    const exported = await until(() => fs.readdirSync(out), (names) => names.length === 1)
    const note = path.join(out, exported[0], 'Exported.md')
    await until(() => fs.existsSync(note), Boolean)
    expect(fs.readFileSync(note, 'utf8')).toContain('Typed before the export.')
  })
})
