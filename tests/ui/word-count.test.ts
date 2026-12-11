/**
 * A note's length, said the same way in both places (PROGRESS.md decision 189).
 * The line under a note's name and the status bar counted words with different
 * rules: one split "well-known" in two and left code out, the other kept it one
 * word and counted the code, so the same note read "7 words" and "9 words".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Count.md': "# Count\n\nA well-known café, isn't it?\n\n```js\nconst x = 1\n```\n" })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const wordsIn = (selector: string): string =>
  ok(dir, 'eval', `[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => el.textContent).find((text) => /words?$/.test(text)) ?? ''`)
    .value as string

describe('a note’s word count (decision 189)', () => {
  it('is the same under its name and in the status bar, with code left out and a hyphenated word one word', async () => {
    ok(dir, 'call', 'openNote', '"Count.md"', '{"keep":true}')
    await until(() => [wordsIn('.note__subline span'), wordsIn('.status-bar__item')], ([under, status]) => under !== '' && status !== '')
    expect(wordsIn('.note__subline span')).toBe('6 words')
    expect(wordsIn('.status-bar__item')).toBe('6 words')
  })
})
