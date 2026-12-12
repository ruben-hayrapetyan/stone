/**
 * A setext heading, words underlined with `===` or `---`, is a heading wherever the editor draws one (PROGRESS.md
 * decision 290). The Outline and a contents block left out a README's "Stone" and "Install", and following
 * [[Readme#Install]] opened the note at its top.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const filler = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}.`).join('\n\n')

beforeAll(() => {
  writeVault(vault, {
    'Readme.md': `Stone\n=====\n\n\`\`\`toc\n\`\`\`\n\n${filler}\n\nInstall\n-------\n\nHere.\n`,
    'Links.md': 'See [[Readme#Install]].\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
  selection: { line: number } | null
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const outline = (): string[] => evalIn("[...document.querySelectorAll('.outline__row')].map((r) => r.innerText)")
const contents = (): string[] => evalIn("[...document.querySelectorAll('.cm-toc__link')].map((r) => r.textContent)")

describe('a setext heading (decision 290)', () => {
  it('is listed in the Outline and in a contents block', async () => {
    // First, while the contents block at the top is on screen; a note scrolled past it does not draw it.
    ok(dir, 'call', 'openNote', JSON.stringify('Readme.md'))
    ok(dir, 'run', 'outline')
    ok(dir, 'run', 'focus-tree')
    expect(await until(contents, (found) => found.length > 0, 8000)).toEqual(['Install'])
    expect(await until(outline, (found) => found.length > 0, 8000)).toEqual(['Stone', 'Install'])
  })

  it('is where a link to it leads', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    await until(() => ok(dir, 'doc') as Doc, (doc) => doc.relPath === 'Links.md' && doc.content !== null)
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', 'css=.note[data-focused="true"] [data-wikilink="Readme#Install"]')
    const doc = await until(() => ok(dir, 'doc') as Doc, (shown) => shown.relPath === 'Readme.md' && shown.selection !== null)
    expect(doc.content.split('\n')[doc.selection!.line - 1]).toBe('Install')
  })
})
