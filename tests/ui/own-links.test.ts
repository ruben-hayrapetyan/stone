/**
 * A link to part of the note it is written in is followed and previewed (PROGRESS.md decision 255). `[[#Far]]`
 * named no note, so clicking it did nothing and its card said "Loading…" for good, though Problems passed it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const filler = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}.`).join('\n\n')

beforeAll(() => {
  writeVault(vault, { 'Own.md': `# Own\n\nGo to [[#Far]].\n\n${filler}\n\n## Far\n\nHere at last.\n` })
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

const doc = (): Doc => ok(dir, 'doc') as Doc
const card = (): string => ok(dir, 'eval', "document.querySelector('.hovercard')?.innerText ?? ''").value as string
const link = 'css=.note[data-focused="true"] [data-wikilink="#Far"]'

async function openOwn(): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify('Own.md'))
  await until(doc, (shown) => shown.relPath === 'Own.md' && shown.content !== null)
  ok(dir, 'run', 'focus-tree')
}

describe('a link to a heading in the same note (decision 255)', () => {
  it('shows the section in its card', async () => {
    await openOwn()
    ok(dir, 'hover', 'css=.note__title')
    await until(card, (text) => text === '')
    ok(dir, 'hover', link)
    const text = await until(card, (shown) => shown.includes('Here at last.'), 10_000)
    expect(text).toContain('Own › Far')
  })

  it('takes the caret to the heading when clicked', async () => {
    await openOwn()
    ok(dir, 'click', link)
    const shown = await until(doc, (d) => d.selection !== null && d.content.split('\n')[d.selection.line - 1] === '## Far', 10_000)
    expect(shown.relPath).toBe('Own.md')
  })
})
