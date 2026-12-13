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

async function runShellBlock(relPath: string, code: string): Promise<void> {
  await addNotesTo(dir, vault, { [relPath]: `---\nnotebook: true\n---\n\n\`\`\`bash\n${code}\n\`\`\`\n` })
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
