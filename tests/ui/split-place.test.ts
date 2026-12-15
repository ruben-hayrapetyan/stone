/**
 * A new split of a note opens where the split it came from is, drawn (PROGRESS.md decision 626, the fourth audit's
 * tabs-windows 8). It opened at the note's last remembered place, where an editor for it last closed, which the split
 * still open had long left, and when that place was far down the page the new split showed no line of the note
 * until scrolled. VS Code's Split Editor opens the copy at the original's place and caret. A tab shown again came back
 * a line or two off, its scroll put back in pixels before the lines above it were measured; both now come back to the
 * line that was at the top.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const LONG = 'Notes/Long.md'
const OTHER = 'Notes/Other.md'

beforeAll(() => {
  const paragraphs = Array.from({ length: 300 }, (_, i) => `Paragraph ${i + 1}, long enough to fill most of a line.`)
  writeVault(vault, { [LONG]: `# Long\n\n${paragraphs.join('\n\n')}\n`, [OTHER]: '# Other\n\nShort.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const scroller = (pane: number): string => `.panes__pane[data-pane-index="${pane}"] .note__scroll`
/** The paragraph at the top of a split, and how many of the note's lines are drawn in sight there. */
const seen = (pane: number): { top: number; drawn: number } =>
  ok(dir, 'eval', `(() => {
    const box = document.querySelector('${scroller(pane)}')?.getBoundingClientRect()
    if (!box) return { top: -1, drawn: 0 }
    const lines = [...document.querySelectorAll('${scroller(pane)} .cm-line')].filter((line) => {
      const at = line.getBoundingClientRect()
      return at.bottom > box.top + 1 && at.top < box.bottom
    })
    const first = lines.map((line) => /Paragraph (\\d+)/.exec(line.textContent)).find(Boolean)
    return { top: first ? Number(first[1]) : 0, drawn: lines.length }
  })()`).value
const front = (): string | null => ok(dir, 'state').activeRelPath
const pause = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

describe('a new split of a note (decision 626)', () => {
  it('opens at the paragraph the split it came from shows, with the lines there drawn', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify(LONG), '{"keep":true}')
    await until(front, (open) => open === LONG)
    // Left far down and come back to, so the note's remembered place is there, then read higher up.
    ok(dir, 'eval', `document.querySelector('${scroller(0)}').scrollTop = 9000; 1`)
    await pause(300)
    ok(dir, 'call', 'openNote', JSON.stringify(OTHER), '{"newTab":true}')
    await until(front, (open) => open === OTHER)
    ok(dir, 'click', `css=.panes__pane[data-pane-index="0"] [role=tab][data-tip="${LONG}"]`)
    await until(front, (open) => open === LONG)
    await pause(300)
    ok(dir, 'eval', `document.querySelector('${scroller(0)}').scrollTop = 3000; 1`)
    await pause(300)
    const reading = seen(0).top
    expect(reading).toBeGreaterThan(20)

    ok(dir, 'run', 'split')
    const copy = await until(() => seen(1), (now) => now.drawn > 5 && Math.abs(now.top - reading) <= 2, 5000)
    expect(Math.abs(copy.top - reading)).toBeLessThanOrEqual(2)
  })
})

describe('a tab shown again (decision 626)', () => {
  it('has the paragraph it was left at at its top again', async () => {
    ok(dir, 'call', 'closePane', '1')
    await until(() => ok(dir, 'state', 'panes').panes.length, (n) => n === 1)
    ok(dir, 'eval', `document.querySelector('${scroller(0)}').scrollTop = 6000; 1`)
    await pause(400)
    const left = seen(0).top
    ok(dir, 'click', `css=.panes__pane[data-pane-index="0"] [role=tab][data-tip="${OTHER}"]`)
    await until(front, (open) => open === OTHER)
    ok(dir, 'click', `css=.panes__pane[data-pane-index="0"] [role=tab][data-tip="${LONG}"]`)
    await until(front, (open) => open === LONG)
    await pause(600)
    expect(seen(0).top).toBe(left)
  })
})
