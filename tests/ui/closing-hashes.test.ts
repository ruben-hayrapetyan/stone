/**
 * A heading that ends in hashes, `## Steps ###`, is named by its words (PROGRESS.md decision 289). CommonMark reads
 * the closing hashes as marks, and the editor hides them, but the Outline and a contents block listed
 * "Steps ###", and following [[Closed#Steps]] opened the note at its top.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const filler = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}.`).join('\n\n')

beforeAll(() => {
  writeVault(vault, {
    'Closed.md': `# Plan ##\n\n\`\`\`toc\n\`\`\`\n\n${filler}\n\n## Steps ###\n\nHere.\n`,
    'Links.md': 'See [[Closed#Steps]].\n'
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

describe('a heading that ends in hashes (decision 289)', () => {
  it('is listed by its words in the Outline and in a contents block', async () => {
    // First, while the contents block at the top is on screen; a note scrolled past it does not draw it.
    ok(dir, 'call', 'openNote', JSON.stringify('Closed.md'))
    ok(dir, 'run', 'outline')
    expect(await until(outline, (found) => found.length === 2)).toEqual(['Plan', 'Steps'])
    ok(dir, 'run', 'focus-tree')
    expect(await until(contents, (found) => found.length === 1)).toEqual(['Steps'])
  })

  it('is where a link to its words leads', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    await until(() => ok(dir, 'doc') as Doc, (doc) => doc.relPath === 'Links.md' && doc.content !== null)
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', 'css=.note[data-focused="true"] [data-wikilink="Closed#Steps"]')
    const doc = await until(() => ok(dir, 'doc') as Doc, (shown) => shown.relPath === 'Closed.md' && shown.selection !== null)
    expect(doc.content.split('\n')[doc.selection!.line - 1]).toBe('## Steps ###')
  })
})
