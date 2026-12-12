/**
 * The Outline lists a note's headings as the index does, open or closed (PROGRESS.md decision 247). Its own loop
 * toggled code on any ``` or ~~~ line and read comments and the frontmatter as text, so it listed a heading
 * parked in a comment, a YAML comment and a line inside a ~~~ block, and missed the heading after it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = '---\n# a yaml comment\ntags: x\n---\n# Kept\n%%\n# Parked\n%%\n~~~md\n```\n# In code\n~~~\n## After\n'

beforeAll(() => {
  writeVault(vault, { 'Outlined.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Outlined.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const rows = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.outline__row')].map((row) => row.textContent.trim())`).value as string[]

describe('the Outline of an open note (decision 247)', () => {
  it('lists the headings the index lists', async () => {
    ok(dir, 'call', 'setSidePanel', '"outline"')
    expect(await until(rows, (found) => found.length > 0, 15_000)).toEqual(['Kept', 'After'])
  })
})
