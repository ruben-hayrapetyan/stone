/**
 * Brackets with no address read as typed in the editor (PROGRESS.md decision 300). "See [1]" read "See 1",
 * underlined as a link that went nowhere, and `- [x]done` read "xdone".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Brackets.md':
      'See [1] and [TODO] here, and [a note][ref].\n\n- [x]done\n\n[ref]: Other.md\n\nA note[^1] and [[Other]] and [site](https://example.com).\n\n[^1]: The note.\n',
    'Other.md': 'Other.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The text of each line the editor draws, without the widgets beside or over it. */
// Each line's words without the widgets drawn beside them, a footnote's number apart (decision 551).
const shownLines = (): string[] =>
  ok(
    dir,
    'eval',
    `[...document.querySelectorAll('.note .cm-line')].map((line) => {
      const copy = line.cloneNode(true)
      copy.querySelectorAll('[contenteditable=false]:not(.tok-footnote--ref)').forEach((w) => w.remove())
      return copy.textContent
    }).filter(Boolean)`
  ).value as string[]

describe('brackets with no address (decision 300)', () => {
  it('read as typed with focus elsewhere, beside a footnote, a wikilink and a link that are drawn', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Brackets.md'))
    ok(dir, 'run', 'focus-tree')
    expect(await until(shownLines, (lines) => lines.some((line) => line.startsWith('A note')), 8000)).toEqual([
      'See [1] and [TODO] here, and [a note][ref].',
      '[x]done',
      '[ref]: Other.md',
      'A note1 and Other and site.',
      '^1: The note.'
    ])
  })
})
