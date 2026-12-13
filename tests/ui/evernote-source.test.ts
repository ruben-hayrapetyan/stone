/**
 * An Evernote web clip keeps the page it came from (PROGRESS.md decision 503): its `<source-url>` comes in as
 * `source:`, as Stone's own clipper writes it. The import dropped it.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-source-'))
const enex = path.join(from, 'Clips.enex')

beforeAll(() => {
  const content = '<en-note><div>Two eggs.</div></en-note>'
  const source = '<source-url>https://x.com/eggs?a=1&amp;b=2</source-url>'
  const attributes = `<note-attributes><source>web.clip7</source>${source}</note-attributes>`
  const note = `<note><title>Eggs</title><content><![CDATA[${content}]]></content><tag>food</tag>${attributes}</note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an Evernote web clip (decision 503)', () => {
  it('keeps the page it came from as its source', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Eggs.md'), 'utf8')
    expect(note).toBe('---\nsource: https://x.com/eggs?a=1&b=2\ntags: [food]\n---\n\nTwo eggs.\n')
  })
})
