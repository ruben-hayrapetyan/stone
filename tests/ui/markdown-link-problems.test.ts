/**
 * Problems checks a markdown link as it checks a wikilink (PROGRESS.md decision 488). `[t](Plan.md#nope)` and
 * `[t](Gone.md)` were not marked in the note nor listed in the panel, while the same links written as wikilinks were.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '# Plan\n\n## Set up\n',
    'Notes/Uses.md': '# Uses\n\n[a](../Plan.md#set-up) [b](/Plan.md#nope) [c](Gone.md)\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const rows = (): string[] =>
  evalIn<string[]>(
    `[...document.querySelectorAll('.problems__row')].map((r) => r.querySelector('.problems__message').textContent)`
  )

describe('a markdown link in Problems (decision 488)', () => {
  it('is listed when its heading or note is missing, and not when it names a heading by its slug', async () => {
    ok(dir, 'run', 'show-problems')
    const listed = await until(rows, (found) => found.length >= 2, 8000)
    expect(listed).toEqual([
      '"Plan" has no heading "nope".',
      'No note named "Gone" yet. Following the link creates it.'
    ])
  })
})
