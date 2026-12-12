/**
 * Following a markdown link to a heading as Obsidian writes it, with `%20` for each space, puts the caret on that
 * heading (PROGRESS.md decision 311). It opened the note at its top.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const filler = Array.from({ length: 60 }, (_, i) => `Line ${i + 1}.`).join('\n\n')

beforeAll(() => {
  writeVault(vault, {
    'Meetings.md': `# Meetings\n\n${filler}\n\n## Meeting with John\n\nNotes.\n`,
    'Links.md': 'See [the meeting](Meetings.md#Meeting%20with%20John).\n'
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

describe('following a markdown link to a heading (decision 311)', () => {
  it('puts the caret on the heading', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Links.md'))
    await until(() => ok(dir, 'doc') as Doc, (doc) => doc.relPath === 'Links.md' && doc.content !== null)
    ok(dir, 'run', 'focus-tree')
    ok(dir, 'click', 'css=.note[data-focused="true"] [data-href="Meetings.md#Meeting%20with%20John"]')
    const doc = await until(() => ok(dir, 'doc') as Doc, (shown) => shown.relPath === 'Meetings.md' && shown.selection !== null)
    expect(doc.content.split('\n')[doc.selection!.line - 1]).toBe('## Meeting with John')
  })
})
