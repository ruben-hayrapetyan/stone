/**
 * An HTML comment is hidden in the exported page (PROGRESS.md decision 302). The page printed it as text, and a
 * comment over several lines as a paragraph with its link drawn.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-html-comments-'))

beforeAll(() => {
  writeVault(vault, {
    'Comments.md': 'Shown <!-- a note to self --> text.\n\n<!--\nDraft: [[Secret]]\n-->\n\nWrite `<!-- this -->` in HTML.\n',
    'Secret.md': 'Secret.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('an HTML comment in an exported page (decision 302)', () => {
  it('is hidden, within a line and over several, and kept as code in a code span', () => {
    const file = path.join(out, 'Comments.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Comments.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body).toContain('Shown  text.')
    expect(body).not.toContain('a note to self')
    expect(body).not.toContain('Draft')
    expect(body).toContain('<code>&lt;!-- this --&gt;</code>')
  })
})
