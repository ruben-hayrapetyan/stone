/**
 * A block's output stays with it when its deletion is undone and when another block is moved past it, as Jupyter
 * and VS Code keep outputs through undo and cell moves (PROGRESS.md decision 691, the fourth audit's figures-outputs
 * 22). Block two came back from ⌘Z without its output, and a block moved past another with ⌥↓ took that one's away.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTE = [
  '# Edit', '', 'One:', '', '```bash', 'echo one', '```', '',
  'Two:', '', '```bash', 'echo two', '```', '',
  'Three:', '', '```bash', 'echo three', '```', ''
].join('\n')
const PANE = '.panes__pane[data-active="true"]'

/** Each block's output as shown, in the note's order, `''` for one showing none. */
const outputs = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('${PANE} .cm-run')].map((run) => {
    const out = run.querySelector('.cm-run__out')
    return out && !out.hidden ? out.textContent : ''
  })`).value as string[]
const offsetOf = (text: string): number => (ok(dir, 'doc').content as string).indexOf(text)

beforeAll(async () => {
  writeVault(vault, { 'Edit.md': NOTE })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
  ok(dir, 'call', 'openNote', '"Edit.md"', JSON.stringify({ keep: true }))
  ok(dir, 'run', 'focus-note')
  ok(dir, 'run', 'run-code-all')
  await until(outputs, (shown) => shown.join('|') === 'one\n|two\n|three\n', 30_000)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a block’s output (decision 691)', () => {
  it('comes back with the block when its deletion is undone', async () => {
    ok(dir, 'select', String(offsetOf('Two:')), String(offsetOf('Three:')))
    ok(dir, 'press', 'Backspace')
    expect(outputs()).toEqual(['one\n', 'three\n'])
    ok(dir, 'press', 'Mod+z')
    expect(await until(outputs, (shown) => shown.length === 3).catch(outputs)).toEqual(['one\n', 'two\n', 'three\n'])
  })

  it('stays with a block another is moved past a line at a time', async () => {
    const start = offsetOf('```bash\necho one')
    ok(dir, 'select', String(start), String(offsetOf('echo one') + 'echo one\n```'.length))
    for (let step = 0; step < 6; step++) ok(dir, 'press', 'Alt+ArrowDown')
    expect((ok(dir, 'doc').content as string).indexOf('echo two')).toBeLessThan(offsetOf('echo one'))
    expect(await until(outputs, (shown) => shown[0] === 'two\n').catch(outputs)).toEqual(['two\n', 'one\n', 'three\n'])
  })
})
