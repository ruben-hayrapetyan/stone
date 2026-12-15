/**
 * A keystroke in lines with no blank line between them costs about what it costs anywhere else in a note (PROGRESS.md
 * decision 654, the fourth audit's long-sessions 10). Such lines are one paragraph, a pasted log or a transcript, and
 * each keystroke parsed the whole of it again and parsed up to the caret for the brackets: 136 ms a key in 5,000
 * lines, where the same lines in paragraphs of five took 3 ms.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const line = (i: number): string => `Line ${i} of a log that runs on without a break, from a long session.`

beforeAll(() => {
  const all = Array.from({ length: 5000 }, (_, i) => line(i + 1))
  const fives = all.map((text, i) => (i % 5 === 4 ? `${text}\n` : text))
  writeVault(vault, { 'Long.md': `# Long\n\n${all.join('\n')}\n`, 'Fives.md': `# Fives\n\n${fives.join('\n')}\n` })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The median time, in ms, the editor takes to work out its next state for a letter typed in the note's middle. */
async function keystrokeMs(note: string): Promise<number> {
  ok(dir, 'call', 'openNote', JSON.stringify(note))
  await new Promise((r) => setTimeout(r, 1500))
  return ok(
    dir,
    'eval',
    `(async () => {
      const view = document.querySelector('.cm-content').cmTile.view
      const settle = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
      const at = view.state.doc.line(Math.floor(view.state.doc.lines / 2)).from + 5
      const times = []
      for (let i = 0; i < 7; i++) {
        const tr = view.state.update({ changes: { from: at + i, insert: 'x' }, userEvent: 'input.type' })
        const t0 = performance.now()
        void tr.state
        times.push(performance.now() - t0)
        view.update([tr])
        await settle()
      }
      return times.sort((a, b) => a - b)[3]
    })()`
  ).value as number
}

describe('a keystroke in 5,000 lines without a blank line (decision 654)', () => {
  it('costs about what it costs in the same lines in paragraphs of five', async () => {
    const fives = await keystrokeMs('Fives.md')
    const long = await keystrokeMs('Long.md')
    expect(long).toBeLessThan(fives * 4 + 6)
  })
})
