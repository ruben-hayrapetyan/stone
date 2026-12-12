/**
 * An Evernote note's pictures and files come in with it (PROGRESS.md decision 341). The export holds each as a
 * base64 `<resource>` that the note's `<en-media>` names by its MD5; the import read neither, and left every
 * picture and attachment behind without a word.
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-media-'))
const enex = path.join(from, 'Trip.enex')

const md5 = (text: string): string => crypto.createHash('md5').update(text).digest('hex')
const resource = (text: string, mime: string, name: string): string =>
  `<resource><data encoding="base64">${Buffer.from(text).toString('base64')}</data><mime>${mime}</mime>` +
  `<resource-attributes><file-name>${name}</file-name></resource-attributes></resource>`

beforeAll(() => {
  const media = `<div><en-media hash="${md5('beach bytes')}" type="image/png"/></div>` +
    `<div><en-media hash="${md5('ticket bytes')}" type="application/pdf"/></div>`
  const content = `<content><![CDATA[<en-note><div>Day one</div>${media}</en-note>]]></content>`
  const resources =
    resource('beach bytes', 'image/png', 'Beach.png') + resource('ticket bytes', 'application/pdf', 'Ticket.pdf')
  const note = `<note><title>Trip</title>${content}${resources}</note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n', 'Attachments/Beach.png': 'my own beach' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

const at = (link: string): string => fs.readFileSync(path.join(vault, decodeURIComponent(link.slice(1))), 'utf8')

describe('an Evernote note’s pictures and files (decision 341)', () => {
  it('come in with it, over nothing already in the vault', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    const result = ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')").value as { imported: number }
    expect(result.imported).toBe(1)
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    const picture = /!\[\]\((\/[^)]+)\)/.exec(note)
    const ticket = /\[Ticket\.pdf\]\((\/[^)]+)\)/.exec(note)
    expect(picture && at(picture[1])).toBe('beach bytes')
    expect(ticket && at(ticket[1])).toBe('ticket bytes')
    expect(fs.readFileSync(path.join(vault, 'Attachments', 'Beach.png'), 'utf8')).toBe('my own beach')
  })
})
