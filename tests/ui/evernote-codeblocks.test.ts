/**
 * An Evernote code block imports as fenced code (PROGRESS.md decision 336). Evernote keeps each line of one in a
 * `<div>`, so the lines came in as paragraphs, and a Python comment became a heading.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-codeblocks-'))
const enex = path.join(from, 'Scripts.enex')

beforeAll(() => {
  const lines = ['# greet', 'def greet():', '&nbsp;&nbsp;&nbsp;&nbsp;print(&quot;hi&quot;)']
  const divs = lines.map((line) => `<div>${line}</div>`).join('')
  const block = `<div style="font-family: Monaco;-en-codeblock:true;">${divs}</div>`
  const note = `<note><title>Greet</title><content><![CDATA[<en-note>${block}</en-note>]]></content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an Evernote code block (decision 336)', () => {
  it('imports as fenced code', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    const result = ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(1)
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Greet.md'), 'utf8')
    expect(note).toContain('```\n# greet\ndef greet():\n    print("hi")\n```')
  })
})
