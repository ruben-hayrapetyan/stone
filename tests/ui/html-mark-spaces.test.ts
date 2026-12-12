/**
 * The words beside an imported page's bold text and links keep their spaces (PROGRESS.md decision 352). Pages often
 * write `<b>Note: </b>text`, the space inside the bold; it came in as `**Note:**text`, which reads "Note:text".
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-html-mark-spaces-'))

beforeAll(() => {
  const text = '<b>Note: </b>bring water, and read<a href="https://example.org/"> the guide </a>first.'
  fs.writeFileSync(path.join(from, 'Hike.html'), `<html><body><p>${text}</p></body></html>`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('the words beside an imported page’s bold text and links (decision 352)', () => {
  it('keep their spaces', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    ok(dir, 'eval', "window.stone.importer.run('markdown', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Hike.md'), 'utf8')
    expect(note).toBe('**Note:** bring water, and read [the guide](https://example.org/) first.\n')
  })
})
