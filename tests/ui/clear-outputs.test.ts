/**
 * A command clears the output of every code block in the note, as Jupyter's and VS Code's Clear All Outputs do
 * (PROGRESS.md decision 689, the fourth audit's figures-outputs 20). Clear was a button on each block, so a long
 * notebook was emptied block by block. A block still running keeps what it has printed, as its own Clear waits for it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
const NOTE = '# Runs\n\n```bash\necho one\n```\n\n```bash\necho two\nsleep 4\necho three\n```\n\nEnd.\n'
const PANE = '.panes__pane[data-active="true"]'

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** Each block's output as shown, `''` for one showing none. */
const outputs = (): string[] =>
  evalIn(`[...document.querySelectorAll('${PANE} .cm-run')].map((run) => {
    const out = run.querySelector('.cm-run__out')
    return out && !out.hidden ? out.textContent : ''
  })`)

beforeAll(async () => {
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
  await addNotesTo(dir, vault, { 'Runs.md': NOTE })
  ok(dir, 'call', 'openNote', '"Runs.md"', JSON.stringify({ keep: true }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Runs.md')
  ok(dir, 'run', 'focus-note')
  ok(dir, 'press', 'Mod+End')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('clearing every output in a note (decision 689)', () => {
  it('is a command in the palette', () => {
    const { commands } = ok(dir, 'commands', 'clear') as { commands: { id: string }[] }
    expect(commands.map((command) => command.id)).toContain('clear-code-outputs')
  })

  it('clears every block that has finished, and leaves one still running', async () => {
    ok(dir, 'run', 'run-code-all')
    // A running block's last line may show without its newline yet.
    await until(outputs, (shown) => shown[0] === 'one\n' && /^two\n?$/.test(shown[1]), 20_000)
    ok(dir, 'run', 'clear-code-outputs')
    expect(outputs()[0]).toBe('')
    expect(outputs()[1]).toMatch(/^two\n?$/)
    await until(outputs, (shown) => shown[1] === 'two\nthree\n', 20_000)
    ok(dir, 'run', 'clear-code-outputs')
    expect(outputs()).toEqual(['', ''])
  }, 60_000)

  it('says so when no block has output to clear', () => {
    const { events } = ok(dir, 'run', 'clear-code-outputs')
    expect(events.toasts.map((toast: { message: string }) => toast.message)).toEqual([
      'No code block in this note has output to clear.'
    ])
  })
})
