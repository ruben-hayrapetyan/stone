/**
 * Typing into a running program (PROGRESS.md decision 96): the line under a
 * running block sends what is typed, in a block run on its own and in a Python
 * notebook session, and ends the input when asked. Real interpreters.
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
const fieldFocused = (): boolean => evalIn("document.activeElement?.classList.contains('cm-run__stdin') ?? false")

async function runBlockIn(relPath: string, content: string, line: number): Promise<void> {
  await addNotesTo(dir, vault, { [relPath]: content })
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true, line }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
  ok(dir, 'run', 'run-code-block')
}

describe('typing into a block run on its own', () => {
  it('sends each line to input() and shows it where the prompt left off', async () => {
    await runBlockIn('In/Once.md', '---\nnotebook: false\n---\n\n```python\nname = input("Name: ")\nprint("Hi", name)\n```\n', 5)
    await until(rowShown, (shown) => shown, 20_000)
    ok(dir, 'click', `css=${block} .cm-run__stdin`)
    ok(dir, 'type', 'Ada')
    ok(dir, 'press', 'Enter')
    await until(status, (text) => text.startsWith('Done'), 20_000)
    expect(output()).toBe('Name: Ada\nHi Ada\n')
    expect(rowShown()).toBe(false)
  }, 60_000)

  it('ends the input with the button, so a program that reads to the end finishes', async () => {
    await runBlockIn('In/Upper.md', '---\nnotebook: false\n---\n\n```bash\ntr a-z A-Z\n```\n', 5)
    await until(rowShown, (shown) => shown, 20_000)
    ok(dir, 'click', `css=${block} .cm-run__stdin`)
    ok(dir, 'type', 'quiet words')
    ok(dir, 'press', 'Enter')
    await until(output, (text) => text === 'quiet words\n')
    // tr writes to a pipe, not a terminal, so it holds its output until its input ends.
    ok(dir, 'click', `css=${block} .cm-run__input >> text=End input`)
    await until(status, (text) => text.startsWith('Done'), 20_000)
    expect(output()).toBe('quiet words\nQUIET WORDS\n')
  }, 60_000)
})

describe('typing into a Python notebook block', () => {
  it('asks for one line at a time, keeping the field focused between questions', async () => {
    await runBlockIn('In/Book.md', '---\nnotebook: true\n---\n\n```python\na = input("First: ")\nb = input("Second: ")\nprint(a + b)\n```\n', 5)
    await until(rowShown, (shown) => shown, 30_000)
    expect(status()).toBe('Waiting for input…')
    ok(dir, 'click', `css=${block} .cm-run__stdin`)
    ok(dir, 'type', 'note')
    ok(dir, 'press', 'Enter')
    await until(output, (text) => text.includes('Second: '), 20_000)
    await until(fieldFocused, (focused) => focused)
    ok(dir, 'type', 'book')
    ok(dir, 'press', 'Enter')
    await until(status, (text) => text.startsWith('Done'), 20_000)
    expect(output()).toBe('First: note\nSecond: book\nnotebook\n')
  }, 60_000)

  it('gives input() the end of input on Ctrl+D, which Python reports', async () => {
    await runBlockIn('In/Eof.md', '---\nnotebook: true\n---\n\n```python\ninput("Again: ")\n```\n', 5)
    await until(rowShown, (shown) => shown, 30_000)
    ok(dir, 'click', `css=${block} .cm-run__stdin`)
    ok(dir, 'press', 'Control+d')
    await until(status, (text) => text.startsWith('Exit 1'), 20_000)
    expect(output()).toContain('EOFError')
  }, 60_000)
})

describe('output printed after a notebook block has finished (decision 152)', () => {
  it('shows a Node timer’s output under the block that set it', async () => {
    await runBlockIn('In/Late.md', '---\nnotebook: true\n---\n\n```javascript\nsetTimeout(() => console.log("late"), 500)\nconsole.log("early")\n```\n', 5)
    await until(status, (text) => text.startsWith('Done'), 20_000)
    await until(output, (text) => text === 'early\nlate\n', 10_000)
  }, 60_000)
})
