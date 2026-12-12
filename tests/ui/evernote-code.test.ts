/**
 * Code imported from Evernote keeps the tags it shows (PROGRESS.md decision 333). Entities in a code sample were
 * decoded first, so `&lt;div&gt;` became a tag that the rules after it removed, and the note kept only "hello".
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-code-'))
const enex = path.join(from, 'Snippets.enex')

beforeAll(() => {
  const code = '<pre><code class="language-html">&lt;div class="box"&gt;hello&lt;/div&gt;</code></pre>'
  const body = `<en-note><p>A box:</p>${code}</en-note>`
  const note = `<note><title>Snippet</title><content><![CDATA[${body}]]></content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('code imported from Evernote (decision 333)', () => {
  it('keeps the tags it shows, and its language', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    const result = ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(1)
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Snippet.md'), 'utf8')
    expect(note).toContain('```html\n<div class="box">hello</div>\n```')
  })
})
