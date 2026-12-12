/**
 * The Links panel shows only the lines whose links count (PROGRESS.md decision 245). It read lines with its own
 * rules, so a link in a `%%` comment or a `~~~` block that held a ``` line was listed as a reason the note links
 * here, beside the line that is.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Board/Site.md': '# Site\n',
    'Board/Plans.md': '%%\n[[Site]] old plan\n%%\n~~~md\n```\n[[Site]] in code\n~~~\nSee [[Site]] now\n',
    'Board/Draft.md': 'Draft %%[[Site]]%% here\nThen [[Site]] for real\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const linkedRows = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.panelrow:not(.panelrow--split) .panelrow__sub')].map((sub) => sub.textContent)`)
    .value as string[]

describe('the lines the Links panel shows (decision 245)', () => {
  it('are the lines whose links the index counts', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Board/Site.md'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Board/Site.md')
    ok(dir, 'run', 'show-links')
    const rows = await until(linkedRows, (found) => found.includes('See [[Site]] now') && found.includes('Then [[Site]] for real'), 15_000)
    expect([...rows].sort()).toEqual(['See [[Site]] now', 'Then [[Site]] for real'])
  })
})
