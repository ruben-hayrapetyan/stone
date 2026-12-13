/**
 * An Evernote export larger than the longest string Node can make comes in (PROGRESS.md decision 408). The importer
 * read the whole export into one string, and a notebook exported with its attachments is often larger than about
 * 512 MB, so its import failed with "That export could not be read." Here six notes, each holding a 68 MB file,
 * make an export of 540 MB.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-large-'))
const enex = path.join(from, 'Archive.enex')
const NOTES = 6
// Base64 of 68 MB, written a megabyte at a time.
const MEGABYTES = 90
const MEGABYTE = 'QUJD'.repeat(256 * 1024)

/** Writes the export a part at a time, as no string could hold it whole. */
async function writeExport(): Promise<void> {
  const out = fs.createWriteStream(enex)
  const write = (text: string): Promise<void> =>
    new Promise((resolve) => (out.write(text) ? resolve() : out.once('drain', () => resolve())))
  await write('<?xml version="1.0"?>\n<en-export>')
  for (let note = 1; note <= NOTES; note++) {
    const content = `<![CDATA[<en-note><div>Scan ${note}.</div></en-note>]]>`
    await write(`<note><title>Scan ${note}</title><content>${content}</content><resource><data encoding="base64">`)
    for (let part = 0; part < MEGABYTES; part++) await write(MEGABYTE)
    await write('</data><mime>application/pdf</mime><resource-attributes>')
    await write(`<file-name>scan-${note}.pdf</file-name></resource-attributes></resource></note>`)
  }
  await write('</en-export>\n')
  await new Promise<void>((resolve) => out.end(resolve))
}

beforeAll(async () => {
  await writeExport()
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 240_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an Evernote export larger than Node’s longest string (decision 408)', () => {
  it('comes in, every note and its file', () => {
    expect(fs.statSync(enex).size).toBeGreaterThan(536_870_888)
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    const result = ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')").value as {
      imported: number
      warnings: string[]
    }
    expect(result).toMatchObject({ imported: NOTES, warnings: [] })
    const notes = fs.readdirSync(path.join(vault, 'Imported')).filter((name) => name.endsWith('.md'))
    expect(notes.sort()).toEqual(Array.from({ length: NOTES }, (_, index) => `Scan ${index + 1}.md`))
    const files = fs.readdirSync(vault, { recursive: true, encoding: 'utf8' })
    const scan = files.find((name) => name.endsWith('scan-1.pdf')) ?? 'scan-1.pdf'
    expect(fs.statSync(path.join(vault, scan)).size).toBe(MEGABYTES * 3 * 256 * 1024)
  }, 240_000)
})
