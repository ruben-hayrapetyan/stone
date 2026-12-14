/**
 * Typing into a running shell block in a notebook (PROGRESS.md decision 516): the line under the block sends what is
 * typed to the block's `read`, through a named pipe, and ends the input when asked. Real shells.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const block = '.panes__pane[data-active="true"] .cm-run'
const output = (): string => evalIn(`document.querySelector('${block} .cm-run__out')?.innerText ?? ''`)
const status = (): string => evalIn(`document.querySelector('${block} .cm-run__status')?.innerText ?? ''`)
const rowShown = (): boolean => evalIn(`Boolean(document.querySelector('${block} .cm-run__input:not([hidden])'))`)

async function runShellBlock(relPath: string, code: string, language = 'bash'): Promise<void> {
  await addNotesTo(dir, vault, { [relPath]: `---\nnotebook: true\n---\n\n\`\`\`${language}\n${code}\n\`\`\`\n` })
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true, line: 5 }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
  ok(dir, 'run', 'run-code-block')
}

describe('typing into a shell block in a notebook (decision 516)', () => {
  it('sends the line typed under the block to its read', async () => {
    await runShellBlock('Shell/Read.md', 'read -r name\necho "Hello, $name"')
    await until(rowShown, (shown) => shown, 30_000)
    ok(dir, 'click', `css=${block} .cm-run__stdin`)
    ok(dir, 'type', 'Ann')
    ok(dir, 'press', 'Enter')
    await until(status, (text) => text.startsWith('Done'), 20_000)
    // What is typed shows where it went in, as a terminal shows it (decision 96).
    expect(output()).toBe('Ann\nHello, Ann\n')
    expect(rowShown()).toBe(false)
  }, 60_000)

  it('ends the input with the button, so a block that reads to the end finishes', async () => {
    await runShellBlock('Shell/Upper.md', 'tr a-z A-Z')
    await until(rowShown, (shown) => shown, 30_000)
    ok(dir, 'click', `css=${block} .cm-run__stdin`)
    ok(dir, 'type', 'quiet words')
    ok(dir, 'press', 'Enter')
    ok(dir, 'click', `css=${block} .cm-run__input >> text=End input`)
    await until(status, (text) => text.startsWith('Done'), 20_000)
    expect(output()).toBe('quiet words\nQUIET WORDS\n')
  }, 60_000)

  it('ends the input on Ctrl+D, and the next block still reads what is typed for it', async () => {
    await runShellBlock('Shell/Eof.md', 'cat; echo "[end]"')
    await until(rowShown, (shown) => shown, 30_000)
    ok(dir, 'click', `css=${block} .cm-run__stdin`)
    ok(dir, 'press', 'Control+d')
    await until(status, (text) => text.startsWith('Done'), 20_000)
    expect(output()).toBe('[end]\n')
    await runShellBlock('Shell/Again.md', 'read -r word; echo "got $word"')
    await until(rowShown, (shown) => shown, 30_000)
    ok(dir, 'click', `css=${block} .cm-run__stdin`)
    ok(dir, 'type', 'more')
    ok(dir, 'press', 'Enter')
    await until(status, (text) => text.startsWith('Done'), 20_000)
    expect(output()).toBe('more\ngot more\n')
  }, 90_000)
})

describe('lines typed and a traceback, in a block’s output (third audit, files-search 11)', () => {
  it('shows each line typed on a line of its own, after the line the block printed before it', async () => {
    await runShellBlock('Shell/Lines.md', 'for i in 1 2 3; do echo "line $i"; done; cat')
    await until(output, (text) => text.includes('line 3'), 30_000)
    ok(dir, 'click', `css=${block} .cm-run__stdin`)
    ok(dir, 'type', 'alpha')
    ok(dir, 'press', 'Enter')
    await until(output, (text) => text.split('alpha').length === 3, 10_000)
    ok(dir, 'type', 'beta')
    ok(dir, 'press', 'Enter')
    await until(output, (text) => text.split('beta').length === 3, 10_000)
    ok(dir, 'press', 'Control+d')
    await until(status, (text) => text.startsWith('Done'), 20_000)
    expect(output()).toBe('line 1\nline 2\nline 3\nalpha\nalpha\nbeta\nbeta\n')
  }, 60_000)

  it('starts the traceback of a stopped block on a line of its own', async () => {
    const ticks = 'import time\nfor i in range(1, 60):\n    print(f"tick {i}", flush=True)\n    time.sleep(0.25)'
    await runShellBlock('Py/Tick.md', ticks, 'python')
    await until(output, (text) => text.includes('tick 3'), 30_000)
    ok(dir, 'run', 'run-code-block')
    await until(status, (text) => text.startsWith('Stopped'), 20_000)
    expect(output()).toMatch(/tick \d+\nTraceback/)
  }, 60_000)
})

describe('stopping a shell block in a notebook (third audit, files-search 8)', () => {
  const runs = '.panes__pane[data-active="true"] .cm-run'
  const each = (part: string): string[] =>
    evalIn(`[...document.querySelectorAll('${runs}')].map((run) => run.querySelector('${part}')?.innerText ?? '')`)
  const listening = (at: number) => (): boolean =>
    evalIn(`Boolean(document.querySelectorAll('${runs}')[${at}]?.querySelector('.cm-run__input:not([hidden])'))`)
  const runAt = (line: number): void => {
    ok(dir, 'call', 'openNote', '"Shell/Stop.md"', JSON.stringify({ keep: true, line }))
    ok(dir, 'run', 'run-code-block')
  }

  it('stops the block, and the next block still has what the one before it set', async () => {
    const fence = (code: string): string => `\`\`\`bash\n${code}\n\`\`\`\n\n`
    const blocks = [fence('A=5'), fence('sleep 20\necho after'), fence('echo "A still $A"')]
    await addNotesTo(dir, vault, { 'Shell/Stop.md': `---\nnotebook: true\n---\n\n${blocks.join('')}` })
    ok(dir, 'press', 'Escape')
    runAt(5)
    await until(() => each('.cm-run__status')[0] ?? '', (text) => text.startsWith('Done'), 30_000)
    runAt(9)
    await until(listening(1), (shown) => shown, 30_000)
    await new Promise((resolve) => setTimeout(resolve, 500))
    runAt(9)
    await until(() => each('.cm-run__status')[1] ?? '', (text) => text.startsWith('Stopped'), 20_000)
    expect(each('.cm-run__note')[1]).not.toMatch(/session ended/)
    runAt(14)
    await until(() => each('.cm-run__status')[2] ?? '', (text) => text.startsWith('Done'), 30_000)
    expect(each('.cm-run__out')[2]).toBe('A still 5\n')
  }, 90_000)
})
