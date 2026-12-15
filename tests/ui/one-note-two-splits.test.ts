/**
 * One note in two splits: each split stays where it was read when the keys come back to it (PROGRESS.md decision 623,
 * the fourth audit's tabs-windows 9). Put the keys back in the left split with ⌘⌥1, or with a click on its tab, and
 * it jumped to the note's top: the page's one text selection was in the other split's copy of the note, and the
 * browser, given the keys to the left one's text, put its caret at the top and scrolled there. A click in the text
 * puts the caret where it lands, and with the note in one split only the selection was in it already.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const LONG = 'Notes/Long.md'

beforeAll(() => {
  const paragraphs = Array.from({ length: 300 }, (_, i) => `Paragraph ${i + 1}, long enough to fill most of a line.`)
  writeVault(vault, { [LONG]: `# Long\n\n${paragraphs.join('\n\n')}\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const scroller = (pane: number): string => `css=.panes__pane[data-pane-index="${pane}"] .note__scroll`
const scrollOf = (pane: number): number =>
  ok(dir, 'eval', `document.querySelector('.panes__pane[data-pane-index="${pane}"] .note__scroll')?.scrollTop ?? -1`)
    .value
const keysIn = (): string =>
  ok(dir, 'eval', `document.activeElement?.closest('[data-pane-index]')?.dataset.paneIndex ?? 'none'`).value
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

/** Long in both splits, the keys in the right one's text and the left one read well down the page. */
async function twoSplitsLeftDown(): Promise<number> {
  ok(dir, 'press', 'Mod+Alt+2')
  await until(keysIn, (pane) => pane === '1')
  ok(dir, 'scroll', scroller(0), '3000')
  await until(() => scrollOf(0), (top) => top > 2000)
  await pause(300)
  return scrollOf(0)
}

describe('one note in two splits (decision 623)', () => {
  beforeAll(async () => {
    ok(dir, 'call', 'openNote', JSON.stringify(LONG), '{"keep":true}')
    await until(() => ok(dir, 'state').activeRelPath, (open) => open === LONG)
    ok(dir, 'run', 'split')
    const editors = (): number => ok(dir, 'eval', `document.querySelectorAll('.panes__pane .cm-content').length`).value
    await until(editors, (n) => n === 2)
  })

  it('keeps the left split where it was read when ⌘⌥1 puts the keys back in it', async () => {
    const read = await twoSplitsLeftDown()
    ok(dir, 'press', 'Mod+Alt+1')
    await until(keysIn, (pane) => pane === '0')
    await pause(300)
    expect(Math.abs(scrollOf(0) - read)).toBeLessThan(40)
  })

  it('keeps it there when a click on its tab puts the keys back in it', async () => {
    const read = await twoSplitsLeftDown()
    ok(dir, 'click', `css=.panes__pane[data-pane-index="0"] [role=tab][data-tip="${LONG}"]`)
    await until(keysIn, (pane) => pane === '0')
    await pause(300)
    expect(Math.abs(scrollOf(0) - read)).toBeLessThan(40)
  })
})
