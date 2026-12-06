/**
 * Quick open's Shift+Enter puts only the chosen note beside the one being read
 * (friction log, nav 13; PROGRESS.md decision 115). The new split began as a
 * copy of the current tab and the chosen note was added to it, so it held both.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(async () => {
  ok(dir, 'launch', '--vault', vault)
  await addNotes(dir, vault, { 'Front.md': '# Front\n\none\ntwo\nthree\nfour\nfive\n', 'Beta Spec.md': '# Beta Spec\n' })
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
