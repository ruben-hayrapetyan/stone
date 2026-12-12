/**
 * A note named by its first heading is called by the words the note shows (PROGRESS.md decision 259). The index
 * kept the heading's markdown as the title, so "# **Launch** plan" put its stars on the link card, in views, on
 * canvas cards and at the top of an export.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-heading-titles-'))

beforeAll(() => {
  writeVault(vault, {
    'Launch.md': '# **Launch** plan\n\nBody.\n',
    'Plan.md': '# Plan\n\nSee [[Launch]].\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

const card = (): string => ok(dir, 'eval', "document.querySelector('.hovercard__title')?.textContent ?? ''").value as string

describe('a note titled by a heading with marks (decision 259)', () => {
  it('is named without them on the link card', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Plan.md'))
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'hover', 'css=.note__title')
    await until(card, (text) => text === '')
    ok(dir, 'hover', 'css=.note[data-focused="true"] [data-wikilink="Launch"]')
    expect(await until(card, (text) => text !== '' && text !== 'Launch')).toBe('Launch plan')
  })

  it('is named without them at the top of an export', () => {
    const file = path.join(out, 'Launch.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Launch.md')").value).toBe(file)
    const page = fs.readFileSync(file, 'utf8')
    expect(page).toContain('<title>Launch plan</title>')
    expect(page.split('<body>')[1].match(/>Launch plan<\/h1>/g)).toHaveLength(1)
  })
})
