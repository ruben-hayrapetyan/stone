/**
 * A preview leaves out the heading it takes as its title (PROGRESS.md decision 368, answering the open question).
 * The hover card and an embed show a note's first heading as their title, and the text under it began with the
 * same heading again: `Site (3).md` headed "# Site two" showed "Site two" over "Site two".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Site (3).md': '# Site two\n\nThe second site.\n',
    'Links.md': 'See [[Site (3)]].\n\n![[Site (3)]]\n'
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const card = (): string => evalIn<string>("document.querySelector('.hovercard')?.innerText ?? ''")
const embed = (): string => evalIn<string>("document.querySelector('.cm-embed--note')?.innerText ?? ''")
const timesNamed = (text: string): number => text.split('Site two').length - 1

describe('a preview of a note headed with its title (decision 368)', () => {
  it('names the heading once, in an embed', async () => {
    const text = await until(embed, (shown) => shown.includes('The second site.'))
    expect(timesNamed(text)).toBe(1)
  })

  it('names the heading once, in the card over a link', async () => {
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'hover', 'css=.note[data-focused="true"] [data-wikilink="Site (3)"]')
    const text = await until(card, (shown) => shown.includes('The second site.'))
    expect(timesNamed(text)).toBe(1)
  })
})
