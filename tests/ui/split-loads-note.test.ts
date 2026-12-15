/**
 * A split shows its note however it came to be open: made beside with a note not yet loaded, as a document's Split
 * and a tab's "Open in a new split" make one, or restored on relaunch behind the split in front (PROGRESS.md decision
 * 671). Only the note a tab was switched to was loaded, so such a split stayed blank until clicked.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const textIn = (pane: number): string =>
  ok(dir, 'eval', `document.querySelector('[data-pane-index="${pane}"] .cm-content')?.innerText ?? ''`).value as string

beforeAll(() => {
  writeVault(vault, { 'A.md': '# A\n\nalpha text\n', 'B.md': '# B\n\nbeta text\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a split’s note (decision 671)', () => {
  it('shows in a split made beside with a note never opened', async () => {
    ok(dir, 'call', 'openNote', '"A.md"', '{"keep":true}')
    await until(() => textIn(0), (text) => text.includes('alpha text'))
    ok(dir, 'call', 'splitPane', '"right"', '"B.md"')
    expect(await until(() => textIn(1), (text) => text.includes('beta text')).catch(() => textIn(1))).toContain(
      'beta text'
    )
  })

  it('shows in every split restored on relaunch, not only the one in front', async () => {
    ctl(dir, 'quit')
    ok(dir, 'launch', '--vault', vault, '--no-build')
    await until(() => ok(dir, 'state', 'panes').panes.length as number, (count) => count === 2)
    expect(await until(() => textIn(1), (text) => text.includes('beta text')).catch(() => textIn(1))).toContain(
      'beta text'
    )
    expect(await until(() => textIn(0), (text) => text.includes('alpha text')).catch(() => textIn(0))).toContain(
      'alpha text'
    )
  })
})
