/**
 * Every reader finds a note's frontmatter as the index does (PROGRESS.md decision 261). The link card cut the note
 * at the first three dashes, so "summary: Q1 --- Q2" put "Q2" and the closing line on the card; the word count
 * missed a closing `--- ` with a space after it and counted the properties; and the excerpt cut frontmatter a
 * second time from a body that had none, so a rule opening the text took the paragraph after it away.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Links.md': 'See [[Summary]].\n',
    'Summary.md': '---\nsummary: Q1 --- Q2\n---\nBody text.\n',
    'Spaced.md': '---\ntitle: A\n--- \nBody words here.\n',
    'Ruled.md': '---\ntitle: R\n---\n---\nIntro text.\n---\nMore.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const card = (): string => evalIn("document.querySelector('.hovercard')?.innerText ?? ''")
const wordsIn = (selector: string): string =>
  evalIn(`[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => el.textContent).find((text) => /words?$/.test(text)) ?? ''`)

describe('a note’s frontmatter, as each reader finds it (decision 261)', () => {
  it('is left off the link card, whatever dashes its values hold', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'hover', 'css=.note__title')
    await until(card, (text) => text === '')
    ok(dir, 'hover', 'css=.note[data-focused="true"] [data-wikilink="Summary"]')
    const text = await until(card, (shown) => shown.includes('Body text.'))
    expect(text).not.toContain('Q2')
  })

  it('is left out of the word count when its closing line has a space after it', async () => {
    ok(dir, 'call', 'openNote', '"Spaced.md"', '{"keep":true}')
    await until(() => wordsIn('.status-bar__item'), (status) => status !== '')
    expect(await until(() => wordsIn('.note__subline span'), (under) => under !== '')).toBe('3 words')
    expect(wordsIn('.status-bar__item')).toBe('3 words')
  })

  it('leaves the excerpt the text under a rule that opens the note', async () => {
    const excerpt = await until(
      () => evalIn<string>("window.stone.notes.list().then((notes) => notes.find((n) => n.relPath === 'Ruled.md')?.excerpt ?? '')"),
      (text) => text !== ''
    )
    expect(excerpt).toContain('Intro text.')
  })
})
