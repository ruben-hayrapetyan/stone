/**
 * Following a link to a heading written with marks lands on that heading (PROGRESS.md decision 253). The line
 * was found by the heading's raw text, so clicking `[[Plan#Bold part]]` opened Plan at the top when the heading
 * read "## **Bold** part", though Problems passed the link and its embed showed the section.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const filler = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}.`).join('\n\n')

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': `# Plan\n\n${filler}\n\n## **Bold** part\n\nHere.\n`,
    'Links.md': 'See [[Plan#Bold part]].\n'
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

describe('following a link to a heading with marks (decision 253)', () => {
  it('puts the caret on the heading', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    await until(() => ok(dir, 'doc') as Doc, (doc) => doc.relPath === 'Links.md' && doc.content !== null)
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', 'css=.note[data-focused="true"] [data-wikilink="Plan#Bold part"]')
    const doc = await until(() => ok(dir, 'doc') as Doc, (shown) => shown.relPath === 'Plan.md' && shown.selection !== null)
    expect(doc.content.split('\n')[doc.selection!.line - 1]).toBe('## **Bold** part')
  })
})
