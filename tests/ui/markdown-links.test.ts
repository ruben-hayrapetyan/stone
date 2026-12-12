/**
 * Following a markdown link `[text](href)` by clicking it (PROGRESS.md
 * decision 194). A click follows a wikilink and a bare web address, as
 * decision 67 says, but a markdown link was drawn with no target, so clicking
 * one did nothing at all: not to a note, not to a web page. A note made by
 * following a link to a path lost the path's slashes, `[[Archive/Later]]`
 * making `ArchiveLater` in the folder new notes go to.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plans/From.md':
      'Go to [the plan](Plan.md) or [the site](https://example.org/page) or [a new one](./Fresh.md) or [[Archive/Later]] now.\n\nSecond line.\n',
    'Plans/Plan.md': '# Plan\n\nThe plan.\n',
    'Plan.md': '# Plan at the root\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The middle of a piece of text in the focused note, as `x,y` for a click. */
const pointOf = (text: string): string =>
  ok(
    dir,
    'eval',
    `(() => {
      const walker = document.createTreeWalker(document.querySelector('.note[data-focused="true"] .cm-content'), NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const at = node.data.indexOf(${JSON.stringify(text)})
        if (at === -1) continue
        const range = document.createRange()
        range.setStart(node, at)
        range.setEnd(node, at + ${text.length})
        const box = range.getBoundingClientRect()
        return Math.round(box.left + box.width / 2) + ',' + Math.round(box.top + box.height / 2)
      }
      return ''
    })()`
  ).value as string

const openFromWithLinksDrawn = async (): Promise<void> => {
  ok(dir, 'call', 'openNote', '"Plans/From.md"', '{"keep":true}')
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Plans/From.md')
  ok(dir, 'run', 'focus-note')
  // The caret on the last line, so the first is drawn with its links rather than as markdown.
  ok(dir, 'press', 'Mod+End')
  await until(() => pointOf('the plan'), (point) => point !== '')
}

describe('clicking a markdown link (decision 194)', () => {
  it('opens the note it names, beside the note it is written in', async () => {
    await openFromWithLinksDrawn()
    ok(dir, 'click', pointOf('the plan'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Plans/Plan.md')
  })

  it('opens a web address in the browser', async () => {
    await openFromWithLinksDrawn()
    ok(dir, 'click', pointOf('the site'))
    await until(() => JSON.stringify(ok(dir, 'external').external), (log) => log.includes('https://example.org/page'))
    expect(ok(dir, 'doc').relPath).toBe('Plans/From.md')
  })

  it('makes a note that does not exist yet where the link says, as following a wikilink does', async () => {
    await openFromWithLinksDrawn()
    ok(dir, 'click', pointOf('a new one'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel !== 'Plans/From.md', 10_000)
    expect(ok(dir, 'doc').relPath).toBe('Plans/Fresh.md')
  })

  it('makes a note a wikilink names by its path in that folder', async () => {
    await openFromWithLinksDrawn()
    ok(dir, 'click', pointOf('Archive/Later'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel !== 'Plans/From.md', 10_000)
    expect(ok(dir, 'doc').relPath).toBe('Archive/Later.md')
  })
})
