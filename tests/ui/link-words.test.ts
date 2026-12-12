/**
 * A markdown link reads as its words, and shows its address again while the caret is on its line (PROGRESS.md
 * decision 299). The editor showed "sitehttps://example.com" for `[site](https://example.com)`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const LINE = 'See [site](https://example.com), [plan](Other.md "The plan") and [the plan](<My Plan.md>) here.'

beforeAll(() => {
  writeVault(vault, { 'Links.md': `${LINE}\n\nEnd.\n`, 'Other.md': 'Other.\n', 'My Plan.md': 'Plan.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The words the link line shows, without the widgets beside it. */
const linkLine = (): string =>
  ok(
    dir,
    'eval',
    "(() => { const line = [...document.querySelectorAll('.note .cm-line')].find((l) => l.textContent.includes('See')); if (!line) return ''; const copy = line.cloneNode(true); copy.querySelectorAll('[contenteditable=false]').forEach((w) => w.remove()); return copy.textContent })()"
  ).value as string

describe('a markdown link (decision 299)', () => {
  it('shows its words alone while the caret is elsewhere', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    ok(dir, 'run', 'focus-tree')
    expect(await until(linkLine, (text) => text.includes('here'), 8000)).toBe('See site, plan and the plan here.')
  })

  it('shows its address and title again with the caret on its line', async () => {
    ok(dir, 'run', 'focus-note')
    ok(dir, 'press', 'Mod+Home')
    expect(await until(linkLine, (text) => text.includes('('), 5000)).toBe(LINE)
  })
})
