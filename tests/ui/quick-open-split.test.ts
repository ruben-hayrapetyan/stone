/**
 * Quick open's Shift+Enter puts only the chosen note beside the one being read
 * (friction log, nav 13; PROGRESS.md decision 115). The new split began as a
 * copy of the current tab and the chosen note was added to it, so it held both.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(async () => {
  ok(dir, 'launch', '--vault', vault)
  await addNotes(dir, vault, { 'Front.md': '# Front\n\none\ntwo\nthree\nfour\nfive\n', 'Beta Spec.md': '# Beta Spec\n' })
  fs.writeFileSync(path.join(vault, 'script.py'), 'a = 1\nb = 2\nc = 3\nd = 4\n')
  ok(dir, 'call', 'openNote', JSON.stringify('Front.md'), '{"keep":true}')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Pane {
  tabs: { relPath: string }[]
}
const panes = (): string[][] => (ok(dir, 'state', 'panes').panes as Pane[]).map((pane) => pane.tabs.map((tab) => tab.relPath))
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

async function quickOpen(query: string): Promise<void> {
  ok(dir, 'press', 'Mod+p')
  await until(() => evalIn<boolean>("Boolean(document.querySelector('[aria-label=\"Go to file\"] input'))"), (open) => open)
  ok(dir, 'type', query)
}

describe('quick open, Shift+Enter', () => {
  it('opens the chosen note alone in the new split', async () => {
    await quickOpen('bspec')
    await until(() => evalIn<string>("document.querySelector('.palette__row[data-active=\"true\"]')?.innerText ?? ''"), (row) => row.includes('Beta Spec'))
    ok(dir, 'press', 'Shift+Enter')
    await until(panes, (list) => list.length === 2)
    expect(panes()).toEqual([['Front.md'], ['Beta Spec.md']])
  })
})

describe('quick open, a name and a line (decision 179)', () => {
  const activeRow = (): string => evalIn("document.querySelector('.palette__row[data-active=\"true\"]')?.innerText ?? ''")

  it('opens a note at the line typed after its name', async () => {
    await quickOpen('Front:6')
    await until(activeRow, (row) => row.includes('Front') && row.includes('line 6'))
    ok(dir, 'press', 'Enter')
    await until(() => ok(dir, 'doc'), (doc: { relPath: string; selection: { line: number } }) => doc.relPath === 'Front.md' && doc.selection.line === 6)
  })

  it('opens a code file at the line typed after its name', async () => {
    await quickOpen('script.py:3')
    await until(activeRow, (row) => row.includes('script.py') && row.includes('line 3'))
    ok(dir, 'press', 'Enter')
    const caretLine = (): string =>
      evalIn("document.querySelector('.panes__pane[data-active=\"true\"] .cm-activeLineGutter')?.textContent ?? ''")
    await until(caretLine, (line) => line === '3')
    expect(evalIn<boolean>("document.activeElement?.classList.contains('cm-content') ?? false")).toBe(true)
  })
})
