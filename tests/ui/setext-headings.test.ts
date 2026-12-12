/**
 * Words over a line of `===` or `---` are no heading in Stone, as its editor shows them (PROGRESS.md decision 294,
 * which undoes 290). The editor shows them as a paragraph, and `---` as a rule; decision 290 had the Outline and a
 * contents block list them as headings beside it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Readme.md': '# Guide\n\n```toc\n```\n\nIntro\n=====\n\nWords\n---\n\n## Real part\n\nEnd.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const outline = (): string[] => evalIn("[...document.querySelectorAll('.outline__row')].map((r) => r.innerText)")
const contents = (): string[] => evalIn("[...document.querySelectorAll('.cm-toc__link')].map((r) => r.textContent)")
const rules = (): number => evalIn("document.querySelectorAll('.note[data-focused=\"true\"] .cm-content .tok-hr').length")

describe('words over === or --- (decision 294)', () => {
  it('are a paragraph and a rule in the editor, and no heading in the Outline or a contents block', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Readme.md'))
    ok(dir, 'run', 'outline')
    ok(dir, 'run', 'focus-tree')
    expect(await until(contents, (found) => found.length > 0, 8000)).toEqual(['Real part'])
    expect(await until(outline, (found) => found.length > 0, 8000)).toEqual(['Guide', 'Real part'])
    expect(rules()).toBe(1)
  })
})
