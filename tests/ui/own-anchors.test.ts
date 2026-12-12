/**
 * A link to a heading in the same note is checked against the headings the index lists (PROGRESS.md decision 252).
 * The note's own headings were read with code skipped and nothing else, so `[[#Goals]]` was marked as broken under
 * "## Goals %%v2%%", which a link from another note found.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Goals.md': '# Goals\n\n## Next %%v2%%\n\nSee [[#Next]] and [[#Nowhere]].\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Goals.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const marks = (): string[] =>
  ok(
    dir,
    'eval',
    `[...new Set([...document.querySelectorAll('.note[data-focused="true"] .cm-problem')].map((m) => m.getAttribute('title')))]`
  ).value as string[]

describe('a link to a heading in the same note (decision 252)', () => {
  it('is marked only when the heading is not there', async () => {
    expect(await until(marks, (found) => found.length > 0, 15_000)).toEqual(['This note has no heading "Nowhere".'])
  })
})
