/**
 * A note exported as HTML or PDF carries the output its blocks showed, under each block, as Jupyter's exports do
 * (PROGRESS.md decision 663, the fourth audit's figures-outputs 6). Neither export had any output: a notebook's
 * results could not be shared from Stone at all.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-export-outputs-'))
const blocks = '.panes__pane[data-active="true"] .cm-run'

beforeAll(async () => {
  writeVault(vault, {
    'Results.md':
      '# Results\n\n```python\nprint("out" + "put shown")\n```\n\n' +
      '```python\nimport sys\nsys.stderr.write("trou" + "ble here\\n")\n```\n\nThe end.\n'
  })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
  ok(dir, 'call', 'openNote', '"Results.md"')
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Results.md')
  ok(dir, 'run', 'run-code-all')
  const statuses = (): string[] =>
    ok(dir, 'eval', `[...document.querySelectorAll('${blocks} .cm-run__status')].map((s) => s.innerText)`).value
  await until(statuses, (shown) => shown.length === 2 && shown.every((text) => /^(Done|Exit)/.test(text)), 30_000)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

const written = (file: string): string =>
  fs.existsSync(path.join(out, file)) ? fs.readFileSync(path.join(out, file), 'utf8') : ''

function exported(command: string, file: string): void {
  ok(dir, 'dialogs', '--answer', JSON.stringify(path.join(out, file)))
  ok(dir, 'run', command)
}

describe('a note exported with the output its blocks showed (decision 663)', () => {
  it('carries each block’s output under it in HTML, its errors marked as errors', async () => {
    exported('export-html', 'Results.html')
    const html = await until(() => written('Results.html'), (text) => text.length > 0, 20_000)
    expect(html).toMatch(/<\/pre>\s*<div class="md-output"><pre class="md-output__text">output shown\n<\/pre><\/div>/)
    expect(html).toContain('<span class="md-output__err">trouble here\n</span>')
    expect(html.indexOf('output shown')).toBeLessThan(html.indexOf('trouble here'))
  })

  it('carries each block’s output in the PDF', async () => {
    const file = path.join(out, 'Results.pdf')
    exported('export-pdf', 'Results.pdf')
    await until(() => fs.existsSync(file) && fs.statSync(file).size > 0, (made) => made, 30_000)
    const text = spawnSync('pdftotext', [file, '-'], { encoding: 'utf8' }).stdout
    expect(text).toContain('output shown')
    expect(text).toContain('trouble here')
  })
})
