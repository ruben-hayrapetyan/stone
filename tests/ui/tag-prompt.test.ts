/**
 * The tag dialogs' suggestions (PROGRESS.md decision 196). Show tag and Rename
 * tag list the vault's tags under their field, dropping down as a list does
 * anywhere else, but the dialog hides what reaches past its edge, so all but
 * the top of the first suggestion were cut off.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'One.md': 'About #alpha and #beta.\n',
    'Two.md': 'About #gamma/one, #delta and #epsilon.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const suggestions = (): string[] => evalIn("[...document.querySelectorAll('.modal--prompt .suggest > *')].map((row) => row.textContent)")
/** The suggestions something else is drawn over, at their middle. */
const coveredSuggestions = (): string[] =>
  evalIn(`[...document.querySelectorAll('.modal--prompt .suggest > *')].filter((row) => {
    const box = row.getBoundingClientRect()
    return !row.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
  }).map((row) => row.textContent)`)

describe('the tag dialogs’ suggestions (decision 196)', () => {
  it('shows every tag it suggests, not just the top of the first', async () => {
    ok(dir, 'call', 'openNote', '"One.md"', '{"keep":true}')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'One.md')
    ok(dir, 'run', 'show-tag')
    // Five tags and `gamma`, which `#gamma/one` is nested under (decision 366).
    await until(suggestions, (rows) => rows.length === 6)
    expect(coveredSuggestions()).toEqual([])
    ok(dir, 'press', 'Escape')
  })
})
