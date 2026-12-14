/**
 * A picture or a link whose path sits in angle brackets, `![pic](<My picture.png>)`, is drawn in the editor as the
 * same one written with `%20` is (PROGRESS.md decision 292). The picture alone on its line and the one inside a
 * sentence showed as their markdown, and a link in a table cell as plain text.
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
    'My Plan.md': '# My Plan\n',
    'Note.md': [
      'First line.',
      '',
      '![alone](</Attachments/My picture.png>)',
      '',
      "Inline ![inline](</Attachments/My picture.png> 'A title') here.",
      '',
      '| Link |',
      '| --- |',
      '| [the plan](<My Plan.md>) |',
      ''
    ].join('\n')
  })
  fs.mkdirSync(path.join(vault, 'Attachments'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Attachments', 'My picture.png'), Buffer.from(PNG, 'base64'))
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

describe('a path in angle brackets, in the editor (decision 292)', () => {
  beforeAll(async () => {
    ok(dir, 'call', 'openNote', '"Note.md"')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Note.md')
    ok(dir, 'run', 'focus-note')
    ok(dir, 'press', 'Mod+Home')
  })

  it('draws a picture alone on its line and one inside a sentence', async () => {
    expect((await until(drawnPictures, (alts) => alts.length === 2, 8000)).sort()).toEqual(['alone', 'inline'])
  })

  it('makes a link in a table cell a link to its path, as the same link written with %20 is', () => {
    expect(links()).toEqual([['the plan', 'My%20Plan.md']])
  })
})
