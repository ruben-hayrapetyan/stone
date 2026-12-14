/**
 * A canvas card for a part of a note shows that part and opens at it (PROGRESS.md decision 317). It showed the note's
 * opening words and opened the note at its top.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const filler = Array.from({ length: 40 }, (_, i) => `Line ${i + 1}.`).join('\n\n')

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': `# Plan\n\nIntro.\n\n${filler}\n\n## Part two\n\nSecond part.\n`,
    'Alpha.md': '# Alpha\n\n## Part two\n\nThe second part of **Alpha**.\n\n- [ ] Draft the brief\n- [x] Kick off\n',
    'Board.canvas': JSON.stringify({
      nodes: [
        { id: 'part', type: 'file', file: 'Plan.md', subpath: '#Part two', x: 0, y: 0, width: 260, height: 160 },
        { id: 'tasks', type: 'file', file: 'Alpha.md', subpath: '#Part two', x: 300, y: 0, width: 260, height: 160 }
      ],
      edges: []
    })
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

const cardText = (id = 'part'): string =>
  ok(dir, 'eval', `document.querySelector('[data-node-id="${id}"]')?.innerText ?? ''`).value as string

describe('a canvas card for part of a note (decision 317)', () => {
  it('shows that part under its name', async () => {
    ok(dir, 'run', 'view-canvas')
    const text = await until(() => cardText(), (shown) => shown.includes('Second part.'), 15_000)
    expect(text).toContain('Plan › Part two')
    expect(text).not.toContain('Intro.')
  })

  it('opens the note at that part on a double-click', async () => {
    ok(dir, 'click', 'css=[data-node-id="part"]', '--double')
    const doc = await until(() => ok(dir, 'doc') as Doc, (shown) => shown.relPath === 'Plan.md' && shown.selection !== null)
    expect(doc.content.split('\n')[doc.selection!.line - 1]).toBe('## Part two')
  })
})

describe('a canvas card for part of a note, read as a note’s card is (third audit, canvas-views 21)', () => {
  it('shows the part’s words without their markup, as a whole note’s card shows its opening words', async () => {
    ok(dir, 'run', 'view-canvas')
    const text = await until(() => cardText('tasks'), (shown) => shown.includes('second part'), 15_000)
    expect(text).toBe('Alpha › Part two\nThe second part of Alpha. Draft the brief Kick off')
  })
})
