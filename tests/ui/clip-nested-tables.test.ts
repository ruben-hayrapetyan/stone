/**
 * A table inside a list item or a quote stays in it (PROGRESS.md decision 565, the third audit's import 15). A clipped
 * `<li>Install the tools:<table>…</table></li>` put the table at the margin between `1. Install the tools:` and
 * `2. Run the build.`, which ended the list, and a table in a `<blockquote>` split the quote in two. The clip is posted
 * to Stone's own clipper, as the bookmarklet posts it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, freePort, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
// A port of its own, which the system says is free, as the app starts (decision 607).
let port = 0
const token = 'scenario-token'
const TABLE = '<table><tr><th>Tool</th><th>Version</th></tr><tr><td>node</td><td>22</td></tr></table>'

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
    body: JSON.stringify({ title, url: `https://x.com/${title.toLowerCase()}`, html })
  })
  return ((await response.json()) as { relPath: string }).relPath
}

/** How many tables the open note's editor draws. */
const tables = (): number =>
  ok(dir, 'eval', `document.querySelectorAll('.note[data-focused="true"] .cm-content .cm-table').length`)
    .value as number

describe('a clipped table inside a list item or a quote (third audit, import 15)', () => {
  it('stays in its item, and the list goes on after it', async () => {
    const html = `<ol><li>Install the tools:${TABLE}</li><li>Run the build.</li></ol>`
    const relPath = await clip('Steps', html)
    expect(fs.readFileSync(path.join(vault, relPath), 'utf8')).toContain(
      '1. Install the tools:\n\n   | Tool | Version |\n   | --- | --- |\n   | node | 22 |\n\n2. Run the build.'
    )
    ok(dir, 'call', 'openNote', JSON.stringify(relPath))
    expect(await until(tables, (count) => count > 0, 15_000).catch(tables)).toBe(1)
  })

  it('stays in its quote, which stays whole', async () => {
    const html = `<blockquote><p>Before</p>${TABLE}<p>After</p></blockquote>`
    const relPath = await clip('Quoted', html)
    const note = fs.readFileSync(path.join(vault, relPath), 'utf8')
    expect(note).toContain('> Before\n>\n> | Tool | Version |\n> | --- | --- |\n> | node | 22 |\n>\n> After')
    ok(dir, 'call', 'openNote', JSON.stringify(relPath))
    expect(await until(tables, (count) => count > 0, 15_000).catch(tables)).toBe(1)
  })
})
