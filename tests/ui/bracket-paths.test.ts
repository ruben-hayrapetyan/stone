/**
 * The editor reading a link whose path holds brackets (PROGRESS.md decision 199), as other apps and Stone before
 * decision 198 write it. A picture alone on its line, one inside a sentence, and a link in a table cell all
 * stopped at the first `)`: the pictures showed as missing and the link went to `https://e.org/Stone_(rock`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
// One grey pixel.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='

beforeAll(() => {
  writeVault(vault, {
    'Note.md': [
      'First line.',
      '',
      '![alone](/Attachments/pic%20(1).png)',
      '',
      'Inline ![inline](/Attachments/pic%20(1).png) here.',
      '',
      '| Link |',
      '| --- |',
      '| [rock](https://e.org/Stone_(rock)) |',
      ''
    ].join('\n')
  })
  fs.mkdirSync(path.join(vault, 'Attachments'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Attachments', 'pic (1).png'), Buffer.from(PNG, 'base64'))
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const drawnPictures = (): string[] =>
  evalIn(
    "[...document.querySelectorAll('.note[data-focused=\"true\"] .cm-content img:not(.cm-widgetBuffer)')].filter((img) => img.naturalWidth > 0).map((img) => img.alt)"
  )
const links = (): string[][] =>
  evalIn("[...document.querySelectorAll('.note[data-focused=\"true\"] .cm-content [data-href]')].map((link) => [link.textContent, link.dataset.href])")

describe('a link with brackets in its path, in the editor (decision 199)', () => {
  beforeAll(async () => {
    ok(dir, 'call', 'openNote', '"Note.md"')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Note.md')
    ok(dir, 'run', 'focus-note')
    ok(dir, 'press', 'Mod+Home')
  })

  it('draws a picture alone on its line and one inside a sentence', async () => {
    expect((await until(drawnPictures, (alts) => alts.length === 2)).sort()).toEqual(['alone', 'inline'])
    expect(evalIn<string>("document.querySelector('.note[data-focused=\"true\"] .cm-content').innerText")).not.toMatch(/not in the vault|\.png/)
  })

  it('gives a link in a table cell its whole address', () => {
    expect(links()).toEqual([['rock', 'https://e.org/Stone_(rock)']])
  })
})
