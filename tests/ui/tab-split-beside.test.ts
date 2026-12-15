/**
 * A tab menu's "Open in a new split" keeps the tab and opens the note beside its own split, as VS Code's Split Right
 * and Stone's own split button do (PROGRESS.md decision 665, the fourth audit's tabs-windows 12). It took the tab out of
 * its split, closing the split when it was alone, and put it in a new split after the last one.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

interface Pane { tabs: { relPath: string }[] }
const panes = (): string[][] =>
  (ok(dir, 'state', 'panes').panes as Pane[]).map((pane) => pane.tabs.map((tab) => tab.relPath))

beforeAll(async () => {
  writeVault(vault, { 'A.md': '# A\n', 'B.md': '# B\n', 'C.md': '# C\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', '"A.md"', '{"keep":true}')
  ok(dir, 'call', 'splitPane', '"right"', '"B.md"')
  ok(dir, 'call', 'splitPane', '"right"', '"C.md"')
  await until(panes, (shown) => shown.length === 3)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a tab’s “Open in a new split” (decision 665)', () => {
  it('keeps the tab and opens its note in a split beside its own, from any split', async () => {
    ok(dir, 'click', 'css=.panes__pane[data-pane-index="0"] [data-tab] >> text=A', '--right')
    ok(dir, 'click', 'text=Open in a new split')
    expect(await until(panes, (shown) => shown.length === 4).catch(panes)).toEqual([
      ['A.md'], ['A.md'], ['B.md'], ['C.md']
    ])
    expect(ok(dir, 'state').activeRelPath).toBe('A.md')
  })
})
