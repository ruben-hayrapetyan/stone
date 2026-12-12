/**
 * Following a link to a heading that holds a link, named by its words as the Outline shows them, puts the caret on
 * the heading (PROGRESS.md decision 304). It opened the note at its top.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const filler = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}.`).join('\n\n')

beforeAll(() => {
  writeVault(vault, {
    'Meetings.md': `# Meetings\n\n${filler}\n\n## Meeting with [[John]]\n\nNotes.\n`,
    'John.md': 'John.\n',
    'Links.md': 'See [[Meetings#Meeting with John]].\n'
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

describe('following a link to a heading that holds a link (decision 304)', () => {
  it('puts the caret on the heading', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    await until(() => ok(dir, 'doc') as Doc, (doc) => doc.relPath === 'Links.md' && doc.content !== null)
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', 'css=.note[data-focused="true"] [data-wikilink="Meetings#Meeting with John"]')
    const doc = await until(() => ok(dir, 'doc') as Doc, (shown) => shown.relPath === 'Meetings.md' && shown.selection !== null)
    expect(doc.content.split('\n')[doc.selection!.line - 1]).toBe('## Meeting with [[John]]')
  })
})
