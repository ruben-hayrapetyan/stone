/**
 * A note's word count reads its code blocks as the note shows them (PROGRESS.md decision 260). The count found
 * code blocks with a pattern of its own, which a longer closing fence did not close, so the words after the block
 * went uncounted, and which did not see a fence indented by a space or two, so its code was counted.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Fences.md': '# Fences\n\n```\ncode here\n````\n\nafter words\n\n  ~~~\nmore code\n  ~~~\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const wordsIn = (selector: string): string =>
  ok(dir, 'eval', `[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => el.textContent).find((text) => /words?$/.test(text)) ?? ''`)
    .value as string

describe('the word count of a note with code blocks (decision 260)', () => {
  it('counts the words outside them, under the name and in the status bar', async () => {
    ok(dir, 'call', 'openNote', '"Fences.md"', '{"keep":true}')
    await until(() => [wordsIn('.note__subline span'), wordsIn('.status-bar__item')], ([under, status]) => under !== '' && status !== '')
    expect(wordsIn('.note__subline span')).toBe('3 words')
    expect(wordsIn('.status-bar__item')).toBe('3 words')
  })
})
