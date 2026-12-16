/**
 * A picture or a table in a block's output can be copied, and a picture saved, as in VS Code and Jupyter
 * (PROGRESS.md decision 688, the fourth audit's figures-outputs 19). A right-click on a picture opened no menu, and
 * Copy was offered only for text, so a block that only drew or only showed a table had none. Main's clipboard is
 * logged by stone-ctl, never written; the page's is replaced in the page.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
// A picture big enough to be clicked: one a pixel high had its middle under the text beside it on Linux.
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAAAJUlEQVR42mM4EaDxn5aYYdSCUQtGLRi1YNSCUQtGLRi1YGhYAABaLQ4MxmD6JgAAAABJRU5ErkJggg=='
const TABLE_HTML = '<table><tr><th>a</th><th>b</th></tr><tr><td>1</td><td>2</td></tr></table>'
const TABLE = Buffer.from(TABLE_HTML).toString('base64')
const shows = (mime: string, base64: string): string => `printf '\\033]5379;stone;${mime};${base64}\\007'`

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const block = '.panes__pane[data-active="true"] .cm-run'
const status = (): string => evalIn(`document.querySelector('${block} .cm-run__status')?.innerText ?? ''`)
const ACTIONS = `[...document.querySelectorAll('${block} .cm-run__act')]`
const actions = (): string[] => evalIn(`${ACTIONS}.map((b) => b.textContent)`)

async function runOnItsOwn(relPath: string, code: string): Promise<void> {
  await addNotesTo(dir, vault, { [relPath]: `# Out\n\n\`\`\`bash\n${code}\n\`\`\`\n` })
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true, line: 3 }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
  ok(dir, 'run', 'run-code-block')
  await until(status, (text) => text.startsWith('Done'), 30_000)
  // Off the fence, so the output is drawn under it.
  ok(dir, 'press', 'Mod+End')
}

beforeAll(async () => {
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
  await runOnItsOwn('Out/Picture.md', shows('image/png', PNG))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a picture a block drew (decision 688)', () => {
  it('offers to copy and to save it on a right-click', () => {
    ok(dir, 'click', '--right', `css=${block} .cm-run__figure`)
    const labels = ((ok(dir, 'popup').items ?? []) as { label?: string }[]).map((item) => item.label)
    expect(labels).toEqual(expect.arrayContaining(['Copy Picture', 'Save Picture As…']))
  })

  it('copies it as a picture', () => {
    ok(dir, 'click', '--right', `css=${block} .cm-run__figure`)
    const { events } = ok(dir, 'popup', '--click', 'Copy Picture')
    expect(events.external).toEqual([{ kind: 'clipboard.writeImage', target: '24×24' }])
  })

  it('saves it where the dialog says, as the file it was', async () => {
    const file = path.join(vault, '..', 'saved-picture.png')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    ok(dir, 'click', '--right', `css=${block} .cm-run__figure`)
    const { events } = ok(dir, 'popup', '--click', 'Save Picture As…')
    expect(events.dialogs[0]?.kind).toBe('showSaveDialog')
    const saved = (): string => (fs.existsSync(file) ? fs.readFileSync(file).toString('base64') : '')
    expect(await until(saved, Boolean)).toBe(PNG)
  })
})

describe('a table a block showed (decision 688)', () => {
  it('is copied with Copy as tab-separated rows, when it is all the block showed', async () => {
    await runOnItsOwn('Out/Table.md', shows('text/html', TABLE))
    expect(actions()).toContain('Copy')
    evalIn(`(navigator.clipboard.writeText = (text) => { window.copiedOutput = text; return Promise.resolve() }, true)`)
    evalIn(`${ACTIONS}.find((b) => b.textContent === 'Copy').click(); true`)
    expect(await until(() => evalIn<string | null>('window.copiedOutput ?? null'), Boolean)).toBe('a\tb\n1\t2')
  })
})
