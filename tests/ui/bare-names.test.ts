/**
 * A bare name in an embed is found anywhere in the vault, the attachments folder looked at first (PROGRESS.md decision
 * 370, answering the open question). `![[pic.png]]` was looked for in the attachments folder alone, so in a vault
 * made in Obsidian, which keeps pictures at the root or beside their notes, most pictures read "Missing".
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-bare-names-'))
// Pictures one and two pixels wide, so which one is drawn can be told.
const ONE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
)
const TWO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAEUlEQVR4nGP4z8DwH4QZYAwAR8oH+WdZbrcAAAAASUVORK5CYII=',
  'base64'
)

const put = (relPath: string, data: Buffer | string): void => {
  fs.mkdirSync(path.dirname(path.join(vault, relPath)), { recursive: true })
  fs.writeFileSync(path.join(vault, relPath), data)
}

beforeAll(() => {
  const note = '# Pictures\n\n![[pic.png]]\n\n![one](pic.png)\n\n![[both.png]]\n\n![[paper.pdf]]\n'
  writeVault(vault, { 'Pictures.md': note })
  put('Pics/pic.png', ONE)
  put('Attachments/both.png', TWO)
  put('Other/both.png', ONE)
  put('Docs/paper.pdf', '%PDF-1.4\n%%EOF\n')
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Pictures.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const widths = (): number[] =>
  evalIn<number[]>("[...document.querySelectorAll('.cm-content img')].map((img) => img.naturalWidth)")

describe('a picture or a PDF named alone (decision 370)', () => {
  it('is found in another folder, and in the attachments folder before any other', async () => {
    const drawn = await until(widths, (shown) => shown.length === 3 && shown.every((width) => width > 0))
    expect(drawn).toEqual([1, 1, 2])
  })

  it('opens from its card where it is', async () => {
    const buttons = (): number => evalIn<number>("document.querySelectorAll('.cm-embed--pdf .cm-embed__open').length")
    await until(buttons, (count) => count === 1)
    const opened = ok(dir, 'click', 'css=.cm-embed--pdf .cm-embed__open')
    const paper = { kind: 'openPath', target: expect.stringMatching(/[\\/]Docs[\\/]paper\.pdf$/) }
    expect(opened.events.external).toEqual([paper])
  })

  it('is found when the note is exported as HTML', () => {
    const file = path.join(out, 'Pictures.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Pictures.md')").value).toBe(file)
    const page = fs.readFileSync(file, 'utf8')
    const inlined = (png: Buffer): number => page.split(`data:image/png;base64,${png.toString('base64')}`).length - 1
    expect([inlined(ONE), inlined(TWO)]).toEqual([2, 1])
  })
})
