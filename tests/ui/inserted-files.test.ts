/**
 * A file inserted into a note, named as files often are (PROGRESS.md decision 198). Browsers and screenshot
 * tools name copies `Screenshot (2).png`; the link to it was written with the brackets as they were, and a
 * markdown link ends at the first `)`, so the picture showed as missing and the rest of its name as a stray link.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const picture = path.join(dir, 'picked', 'Screenshot (2).png')
// One grey pixel.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

beforeAll(() => {
  writeVault(vault, { 'Note.md': 'Text.\n' })
  fs.mkdirSync(path.dirname(picture), { recursive: true })
  fs.writeFileSync(picture, Buffer.from(PNG, 'base64'))
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const drawnPictures = (): number =>
  evalIn("[...document.querySelectorAll('.note[data-focused=\"true\"] .cm-content img:not(.cm-widgetBuffer)')].filter((img) => img.naturalWidth > 0).length")
const noteText = (): string => evalIn("document.querySelector('.note[data-focused=\"true\"] .cm-content').innerText")

describe('a file inserted into a note (decision 198)', () => {
  it('shows a picture whose name has brackets', async () => {
    ok(dir, 'call', 'openNote', '"Note.md"')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Note.md')
    ok(dir, 'run', 'focus-note')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'dialogs', '--clear')
    ok(dir, 'dialogs', '--answer', JSON.stringify(picture))
    ok(dir, 'run', 'insert-file')
    await until(() => ok(dir, 'doc').content as string, (text) => text.includes('![Screenshot (2).png]'))
    // Off the picture's line, where its source shows instead.
    ok(dir, 'press', 'Mod+Home')
    await until(drawnPictures, (count) => count === 1)
    expect(noteText()).not.toMatch(/not in the vault|\.png/)
  })
})
