/**
 * A theme or a CSS snippet saved with a byte-order mark, as older Windows Notepad writes, applies in full (PROGRESS.md
 * decision 286). The CSS reached the page with the mark in front of its first selector, which then matched nothing,
 * so the first rule, most often the theme's colours, was lost.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Top.md': 'Top\n',
    'Themes/zinc.css': '\uFEFF:root { --zinc-loaded: yes; }\n',
    'Snippets/wide.css': '\uFEFF:root { --wide-loaded: yes; }\n',
    'Snippets/plain.css': ':root { --plain-loaded: yes; }\n'
  })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ activeTheme: 'Themes/zinc.css', cssSnippets: ['Snippets/plain.css', 'Snippets/wide.css'] }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const variable = (name: string): string => evalIn<string>(`getComputedStyle(document.documentElement).getPropertyValue('${name}').trim()`)
/** The snippets are put in after the theme, so once they are in the page both are. */
const snippetsIn = (): string => evalIn<string>(`document.getElementById('stone-snippets')?.textContent ?? ''`)

describe('a theme and a snippet that start with a byte-order mark (decision 286)', () => {
  it('apply their first rule, as one without the mark does', async () => {
    await until(snippetsIn, (css) => css.includes('--wide-loaded'), 20_000)
    const applied = { plain: variable('--plain-loaded'), theme: variable('--zinc-loaded'), snippet: variable('--wide-loaded') }
    expect(applied).toEqual({ plain: 'yes', theme: 'yes', snippet: 'yes' })
  })
})
