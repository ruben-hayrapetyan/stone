/**
 * A tag takes in the tags nested under it (PROGRESS.md decision 366, answering the open question). Renaming `#proj`
 * renamed `#proj/alpha` with it, but showing `#proj` left out a note tagged only `#proj/alpha`, and its count
 * counted it out.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Alpha.md': '# Alpha\n\nFor #proj/alpha.\n',
    'Proj.md': '# Proj\n\nAll of #proj.\n',
    'Other.md': '# Other\n\nAbout #project and #home.\n'
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Proj.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const shownNotes = (): string[] =>
  evalIn<string[]>("[...document.querySelectorAll('.hit .hit__path')].map((path) => path.textContent)").sort()

describe('a tag with tags nested under it (decision 366)', () => {
  it('counts the notes tagged under it', async () => {
    const counts = await until(
      () => evalIn<{ tag: string; count: number }[]>('window.stone.vault.tags()'),
      (tags) => tags.length > 0
    )
    expect(counts).toContainEqual({ tag: 'proj', count: 2 })
  })

  it('shows the notes tagged under it when clicked in a note, and not a tag it only begins', async () => {
    ok(dir, 'click', "css=.cm-content .tok-tag[data-tag='proj']")
    expect(await until(shownNotes, (notes) => notes.length > 0)).toEqual(['Alpha', 'Proj'])
  })
})
