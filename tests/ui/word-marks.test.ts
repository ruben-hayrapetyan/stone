/**
 * A word with combining marks in it is one word (PROGRESS.md decision 278). A word took letters and digits but no
 * marks, so the count under a Hindi note's name and in the status bar counted each piece between vowel signs.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Hindi.md': 'हिन्दी भाषा\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const wordsIn = (selector: string): string =>
  ok(dir, 'eval', `[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => el.textContent).find((text) => /words?$/.test(text)) ?? ''`)
    .value as string

describe('the word count of a Hindi note (decision 278)', () => {
  it('counts each word once, under the name and in the status bar', async () => {
    ok(dir, 'call', 'openNote', '"Hindi.md"', '{"keep":true}')
    await until(() => [wordsIn('.note__subline span'), wordsIn('.status-bar__item')], ([under, status]) => under !== '' && status !== '')
    expect(wordsIn('.note__subline span')).toBe('2 words')
    expect(wordsIn('.status-bar__item')).toBe('2 words')
  })
})
