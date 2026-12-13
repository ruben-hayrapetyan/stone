/**
 * The word count leaves comments out (PROGRESS.md decision 497): a `%%` aside, a `%%` block and an HTML comment were
 * counted under the note's title and in the status bar, though no reader sees them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Notes.md': ['# Notes', '', 'shown words %%an aside%% <!-- not this -->', '', '%%', 'a hidden block', '%%', ''].join(
      '\n'
    )
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const text = (selector: string): string =>
  ok(dir, 'eval', `document.querySelector(${JSON.stringify(selector)})?.innerText ?? ''`).value as string

describe('the word count (decision 497)', () => {
  it('counts only the words a reader sees, under the title and in the status bar', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Notes.md'))
    expect(await until(() => text('.note__subline'), (shown) => shown.includes('words'), 5000)).toContain('3 words')
    expect(await until(() => text('.status-bar'), (shown) => shown.includes('words'), 5000)).toContain('3 words')
  })
})
