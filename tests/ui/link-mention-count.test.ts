/**
 * The Links panel counts the linked mentions it lists (PROGRESS.md decision 432). It listed each line that links but
 * counted the notes, so a note linking from two lines read "1 linked mention" over two rows, where unlinked mentions
 * are counted by the line.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Site.md': '# Site\n',
    'Plans.md': '# Plans\n\nSee [[Site]] now.\n\nThen [[Site]] again.\n',
    'Draft.md': '# Draft\n\nOnce [[Site]] here.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The heading over the linked mentions, beside the rows listed under it. */
const panel = (): { heading: string; rows: number } =>
  ok(
    dir,
    'eval',
    `({
      heading: [...document.querySelectorAll('.panel__section')].map((s) => s.textContent)
        .find((t) => /\\d+ linked/.test(t)) ?? '',
      rows: document.querySelectorAll('.panelrow:not(.panelrow--split)').length
    })`
  ).value as { heading: string; rows: number }

describe('the count of linked mentions (decision 432)', () => {
  it('counts each line that links, as the rows under it do', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Site.md'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Site.md')
    ok(dir, 'run', 'show-links')
    const shown = await until(panel, (found) => found.rows === 3, 15_000)
    expect(shown.heading).toBe('3 linked mentions')
  })
})
