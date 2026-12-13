/**
 * A note exported as HTML keeps the files it cannot take in beside the page (PROGRESS.md decision 479). A picture too
 * large to take into the page, and any other file the note shows, was written as a `file:///Users/…` address: it
 * opened on this computer only, and showed the folders, the user's name among them, to anyone the page was sent to.
 * They are now copied into a folder beside the page, `Shown files`, and linked there, as a browser saves a page.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-export-beside-'))
/** Over the 8 MB a page takes in. */
const BIG = Buffer.alloc(9 * 1024 * 1024, 7)

beforeAll(() => {
  writeVault(vault, {
    'Shown.md': '# Shown\n\n![[paper.pdf]]\n\n![big](Attachments/big.png)\n\n![small](Attachments/small.png)\n',
    'Docs/paper.pdf': '%PDF-1.4 the paper\n',
    'Attachments/small.png': 'small-picture'
  })
  fs.writeFileSync(path.join(vault, 'Attachments', 'big.png'), BIG)
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('a note exported as HTML with files it cannot take in (decision 479)', () => {
  it('copies them beside the page and links them there, naming no path on this computer', () => {
    const file = path.join(out, 'Shown.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Shown.md')").value).toBe(file)
    const html = fs.readFileSync(file, 'utf8')
    expect(html).not.toContain('file://')
    expect(html).not.toContain(vault)
    expect(html).toContain('Shown%20files/paper.pdf')
    expect(html).toContain('Shown%20files/big.png')
    expect(html).toContain(`data:image/png;base64,${Buffer.from('small-picture').toString('base64')}`)
    expect(fs.readFileSync(path.join(out, 'Shown files', 'paper.pdf'), 'utf8')).toBe('%PDF-1.4 the paper\n')
    expect(fs.readFileSync(path.join(out, 'Shown files', 'big.png')).equals(BIG)).toBe(true)
  })
})
