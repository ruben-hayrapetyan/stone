/**
 * A code or text file open in two splits keeps the typing of both (PROGRESS.md decision 613, the fourth audit's
 * tabs-windows 1). Each split had its own editor and both held the file's one pending write, so typing in the second
 * split straight after the first wrote its document, which never had the first split's typing, over it: gone from the
 * file and from both splits, with nothing said. Notes were not affected; their splits share one document.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const lines = Array.from({ length: 30 }, (_, i) => `x${i} = ${i}`).join('\n')

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n', 'tool.py': `${lines}\n`, 'later.py': `${lines}\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const onDisk = (name: string): string => fs.readFileSync(path.join(vault, name), 'utf8')
const shownIn = (pane: number): string =>
  ok(dir, 'eval', `document.querySelector('.panes__pane[data-pane-index="${pane}"] .cm-content')?.textContent ?? ''`)
    .value as string

async function openInTwoSplits(name: string): Promise<void> {
  ok(dir, 'call', 'openDocument', JSON.stringify(path.join(vault, name)))
  await until(() => shownIn(0), (text) => text.includes('x29 = 29'))
  ok(dir, 'run', 'split')
  await until(() => shownIn(1), (text) => text.includes('x29 = 29'))
}

describe('a code file open in two splits (decision 613)', () => {
  it('keeps the typing of the first split when the second is typed in straight after', async () => {
    await openInTwoSplits('tool.py')
    ok(dir, 'press', 'Mod+Alt+1')
    ok(dir, 'click', 'css=.panes__pane[data-pane-index="0"] .cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', '# left-split')
    ok(dir, 'press', 'Mod+Alt+2')
    ok(dir, 'type', '# right-split ')
    await until(() => onDisk('tool.py'), (text) => text.includes('right-split'), 5000)
    // Past the write's 500 ms wait, so a second write would have landed.
    await new Promise((done) => setTimeout(done, 1200))
    const text = onDisk('tool.py')
    expect(text).toContain('# left-split')
    expect(text).toContain('# right-split')
    expect(shownIn(0)).toContain('# left-split')
    expect(shownIn(0)).toContain('# right-split')
    expect(shownIn(1)).toContain('# left-split')
  })

  it('shows, in a split opened while the typing waits to be written, what was typed', async () => {
    ok(dir, 'call', 'closePane', '1')
    ok(dir, 'call', 'openDocument', JSON.stringify(path.join(vault, 'later.py')))
    await until(() => shownIn(0), (text) => text.includes('x29 = 29'))
    ok(dir, 'click', 'css=.panes__pane[data-pane-index="0"] .cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', '# typed first')
    ok(dir, 'run', 'split')
    expect(await until(() => shownIn(1), (text) => text.includes('x29 = 29'))).toContain('# typed first')
  })
})
