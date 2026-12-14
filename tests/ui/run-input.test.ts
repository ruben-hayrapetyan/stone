/**
 * Typing into a running program (PROGRESS.md decision 96): the line under a
 * running block sends what is typed, in a block run on its own and in a Python
 * notebook session, and ends the input when asked. Real interpreters.
 */
import fs from 'node:fs'
import path from 'node:path'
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

  it('takes the keys at the first question, so the answer does not go into the code (decision 155)', async () => {
    const content = '---\nnotebook: true\n---\n\n```python\nname = input("Name: ")\nprint("hi", name)\n```\n'
    await runBlockIn('In/First.md', content, 5)
    await until(rowShown, (shown) => shown, 30_000)
    await until(fieldFocused, (focused) => focused)
    ok(dir, 'type', 'Ann')
    ok(dir, 'press', 'Enter')
    await until(status, (text) => text.startsWith('Done'), 20_000)
    expect(output()).toBe('Name: Ann\nhi Ann\n')
    expect(ok(dir, 'doc').content).toBe(content)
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

describe('Run all in a notebook (decision 153)', () => {
  const blocks = '.panes__pane[data-active="true"] .cm-run'
  const each = (part: string): string[] => evalIn(`[...document.querySelectorAll('${blocks}')].map((b) => b.querySelector('${part}')?.innerText ?? '')`)
  async function openNote(relPath: string, content: string, count = 2): Promise<void> {
    await addNotesTo(dir, vault, { [relPath]: content })
    ok(dir, 'press', 'Escape')
    ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true }))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
    await until(() => each('.cm-run__status').length, (shown) => shown === count)
  }

  it('runs every block once the one-time question is answered, not only the first', async () => {
    ok(dir, 'call', 'updateSettings', '{"codeRunConfirmed": false}')
    await openNote('In/All.md', '---\nnotebook: true\n---\n\n```python\nx = 41\nprint("one")\n```\n\n```python\nprint(x + 1)\n```\n')
    ok(dir, 'run', 'run-code-all')
    await until(() => evalIn<boolean>(`Boolean(document.querySelector('${blocks} .cm-run__consent:not([hidden])'))`), (shown) => shown)
    ok(dir, 'click', `css=${blocks} .cm-run__consent >> text=Run it`)
    await until(() => each('.cm-run__status'), (list) => list.every((text) => text.startsWith('Done')), 30_000)
    expect(each('.cm-run__out')).toEqual(['one\n', '42\n'])
  }, 60_000)

  it('stops at a block that fails, and says so under the blocks after it', async () => {
    await openNote('In/Fails.md', '---\nnotebook: true\n---\n\n```python\nraise ValueError("no")\n```\n\n```python\nprint("after")\n```\n')
    ok(dir, 'run', 'run-code-all')
    await until(() => each('.cm-run__note')[1] ?? '', (text) => text === 'Not run, since a block before it failed.', 30_000)
    expect(each('.cm-run__status')[0]).toMatch(/^Exit 1/)
    expect(each('.cm-run__out')[1]).toBe('')
  }, 60_000)

  it('runs blocks of two languages top to bottom, and none after a failure (third audit, files-search 7)', async () => {
    const order = path.join(vault, 'In', 'order.txt')
    const fence = (language: string, code: string): string => `\`\`\`${language}\n${code}\n\`\`\`\n\n`
    const blocks = [
      fence('python', `import time\ntime.sleep(1.5)\nopen(${JSON.stringify(order)}, "a").write("py1\\n")`),
      fence('bash', `echo sh1 >> '${order}'`),
      fence('python', 'raise RuntimeError("stop")'),
      fence('bash', `echo sh2 >> '${order}'`)
    ]
    await openNote('In/Mixed.md', `---\nnotebook: true\n---\n\n${blocks.join('')}`, 4)
    ok(dir, 'run', 'run-code-all')
    await until(() => each('.cm-run__status')[2] ?? '', (text) => /^Exit 1/.test(text), 30_000)
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(fs.readFileSync(order, 'utf8')).toBe('py1\nsh1\n')
    expect(each('.cm-run__status')[3]).not.toMatch(/^Done/)
  }, 60_000)
})

describe('outputs stay with their blocks (decision 154)', () => {
  const blocks = '.panes__pane[data-active="true"] .cm-run'
  const outputs = (): string[] => evalIn(`[...document.querySelectorAll('${blocks}')].map((b) => b.querySelector('.cm-run__out')?.innerText ?? '')`)
  const top = '---\nnotebook: true\n---\n\n'
  const added = 'Added:\n\n```python\nprint("new")\n```\n\n'

  it('keeps each output under its block when a block is typed in above them, and the new one has none', async () => {
    await addNotesTo(dir, vault, { 'In/Order.md': `${top}\`\`\`python\nprint("first")\n\`\`\`\n\n\`\`\`python\nprint("second")\n\`\`\`\n` })
    ok(dir, 'press', 'Escape')
    ok(dir, 'call', 'openNote', '"In/Order.md"', '{"keep":true}')
    await until(() => outputs().length, (count) => count === 2)
    ok(dir, 'run', 'run-code-all')
    await until(outputs, (list) => list.join('|') === 'first\n|second\n', 30_000)
    ok(dir, 'click', `css=.panes__pane[data-active="true"] .cm-content`)
    ok(dir, 'select', String(top.length))
    ok(dir, 'type', added)
    await until(() => ok(dir, 'doc').content as string, (text) => text.startsWith(top + added), 10_000)
    await until(outputs, (list) => list.length === 3)
    expect(outputs()).toEqual(['', 'first\n', 'second\n'])
  }, 60_000)

  it('keeps the output of the block below one that is deleted, and lets the deleted one’s go', async () => {
    const first = '```python\nprint("first")\n```\n\n'
    const from = top.length + added.length
    expect((ok(dir, 'doc').content as string).slice(from, from + first.length)).toBe(first)
    ok(dir, 'select', String(from), String(from + first.length))
    ok(dir, 'press', 'Backspace')
    await until(() => outputs().length, (count) => count === 2)
    expect(outputs()).toEqual(['', 'second\n'])
  })
})
