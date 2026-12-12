/**
 * An embed of part of the note it is written in shows that part, in the editor and in an export (PROGRESS.md
 * decision 256). `![[#Far]]` named no note: the editor said "#Far" was not in the vault, and the export printed
 * the word "Far" where the section belonged.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-own-embeds-'))

beforeAll(() => {
  writeVault(vault, { 'Own.md': '# Own\n\nIntro.\n\n![[#Far]]\n\n## Far\n\nHere at last.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

const embeds = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.note[data-focused="true"] .cm-content .cm-embed')].map((e) => e.textContent)`).value as string[]

describe('an embed of part of the same note (decision 256)', () => {
  it('shows the section in the editor', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Own.md'))
    ok(dir, 'run', 'focus-tree')
    const shown = await until(embeds, (found) => found.length === 1 && !found[0].includes('Loading'), 10_000)
    expect(shown[0]).toContain('Here at last.')
  })

  it('prints the section in an export', () => {
    const file = path.join(out, 'Own.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Own.md')").value).toBe(file)
    const page = fs.readFileSync(file, 'utf8')
    expect(page).toContain('<section class="md-embed"><p class="md-embed__from">Far</p>')
  })
})
