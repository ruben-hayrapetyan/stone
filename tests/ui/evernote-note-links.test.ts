/**
 * An Evernote note's links to the export's other notes lead to them (PROGRESS.md decision 350). Evernote writes
 * such a link as `evernote:///view/...`, which led nowhere once imported.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-note-links-'))
const enex = path.join(from, 'Travel.enex')
const guid = '0d0e0f10-1112-1314-1516-171819202122'

const note = (title: string, html: string): string =>
  `<note><title>${title}</title><content><![CDATA[<en-note>${html}</en-note>]]></content></note>`

beforeAll(() => {
  const link = `<a href="evernote:///view/123/s1/${guid}/${guid}/">Packing list</a>`
  const notes = note('Trip', `<div>Pack the ${link}.</div>`) + note('Packing list', '<div>Socks.</div>')
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${notes}</en-export>\n`)
  writeVault(vault, { 'Packing list.md': '# Packing list\n\nMine.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

const backlinks = (relPath: string): string[] =>
  (ok(dir, 'eval', `window.stone.notes.backlinks(${JSON.stringify(relPath)})`).value as { relPath: string }[]).map(
    (linking) => linking.relPath
  )

describe('an Evernote note’s links to other notes (decision 350)', () => {
  it('lead to the imported note of that title', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')")
    const linked = await until(() => backlinks('Imported/Packing list.md'), (found) => found.length > 0, 15_000)
    expect(linked).toEqual(['Imported/Trip.md'])
    expect(backlinks('Packing list.md')).toEqual([])
  })
})
