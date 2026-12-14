/**
 * Bold beside punctuation, with no space, comes in as bold (PROGRESS.md decision 564, the third audit's import 14).
 * `Read the guide<b>(important)</b>first.` came in as `Read the guide**(important)**first.`, and markdown opens no
 * `**` before punctuation after a letter, so the editor showed the asterisks and no bold. Chinese and Japanese, written
 * without spaces, lost most of their bold so. The clip is posted to Stone's own clipper, as the bookmarklet posts it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, freePort, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
// A port of its own, which the system says is free, as the app starts (decision 607).
let port = 0
const token = 'scenario-token'

beforeAll(async () => {
  port = await freePort()
  const settings = { clipperEnabled: true, clipperPort: port, clipperToken: token }
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify(settings))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

async function clip(title: string, html: string): Promise<string> {
  const running = (): boolean =>
    (ok(dir, 'eval', 'window.stone.clipper.status()').value as { running: boolean }).running
  await until(running, (yes) => yes, 15_000)
  const response = await fetch(`http://127.0.0.1:${port}/clip`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Stone-Token': token },
    body: JSON.stringify({ title, url: 'https://x.com/bold', html })
  })
  return ((await response.json()) as { relPath: string }).relPath
}

/** What the open note's editor shows in bold, and the words of the line holding the first of them. */
const shown = (): { bold: string[]; line: string } =>
  ok(
    dir,
    'eval',
    `(() => {
      const bold = [...document.querySelectorAll('.note[data-focused="true"] .cm-content .tok-strong')]
      return { bold: bold.map((el) => el.textContent), line: bold[0]?.closest('.cm-line')?.textContent ?? '' }
    })()`
  ).value as { bold: string[]; line: string }

describe('bold beside punctuation with no space (third audit, import 14)', () => {
  it('comes in as bold the editor shows, without its asterisks', async () => {
    const html = '<p>Read the guide<b>(important)</b>first.</p><p>中文<b>「重要」</b>中文</p>'
    const relPath = await clip('Bold', html)
    const note = fs.readFileSync(path.join(vault, relPath), 'utf8')
    expect(note).toContain('Read the guide<b>(important)</b>first.\n\n中文<b>「重要」</b>中文')
    ok(dir, 'call', 'openNote', JSON.stringify(relPath))
    const seen = await until(shown, ({ bold }) => bold.length >= 2, 15_000).catch(shown)
    expect(seen.bold).toEqual(['(important)', '「重要」'])
    expect(seen.line.replace(/[⠿▾]/g, '')).toBe('Read the guide(important)first.')
  })
})
