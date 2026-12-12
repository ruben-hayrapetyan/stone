/**
 * A note in Chinese has a word count of its characters, under its name and in the status bar (PROGRESS.md decision
 * 315). A paragraph without spaces counted as one word.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Notes.md': '# 笔记\n\n我爱编辑器。\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const wordsIn = (selector: string): string =>
  ok(dir, 'eval', `[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => el.textContent).find((text) => /words?$/.test(text)) ?? ''`)
    .value as string

describe('a word count in Chinese (decision 315)', () => {
  it('counts each character, under the name and in the status bar', async () => {
    ok(dir, 'call', 'openNote', '"Notes.md"', '{"keep":true}')
    await until(() => [wordsIn('.note__subline span'), wordsIn('.status-bar__item')], ([under, status]) => under !== '' && status !== '')
    expect(wordsIn('.note__subline span')).toBe('7 words')
    expect(wordsIn('.status-bar__item')).toBe('7 words')
  })
})
