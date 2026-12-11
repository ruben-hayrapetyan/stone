/**
 * Batch C of the VS Code features (PROGRESS.md): formatting a code block, the
 * variables a session holds, opening code and data files, bracket colours and
 * indent guides, and editing a selection with Claude in place, driven in the
 * real app. Claude is a script in the throwaway folder that prints a recorded
 * answer, so nothing here reaches the network.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
const fakeClaude = path.join(dir, 'fake-claude.sh')

beforeAll(() => {
  // The recorded answer to "make it slow": the selection rewritten.
  fs.writeFileSync(
    fakeClaude,
    `#!/bin/sh\ncat > "${path.join(dir, 'claude-input.txt')}"\nprintf '%s\\n' '{"type":"result","result":"the slow brown fox"}'\n`,
    { mode: 0o755 }
  )
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true, claudeCommand: fakeClaude }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Toast { message: string; tone: string }

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const docText = (): string => ok(dir, 'doc').content as string
const toasts = (): Toast[] => ok(dir, 'state', 'toasts').toasts as Toast[]

async function open(relPath: string, line?: number): Promise<void> {
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true, ...(line === undefined ? {} : { line }) }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
}

describe('14. formatting a code block', () => {
  it('runs the block’s code through the command set for its language, and puts back what it prints', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeFormatters: { python: 'tr a-z A-Z' } }))
    await addNotes({ 'Fmt/Py.md': 'Prose stays.\n\n```py\nx = 1\ny = 2\n```\n\nafter\n' })
    await open('Fmt/Py.md', 3)
    ok(dir, 'run', 'format-code-block')
    await until(docText, (text) => text.includes('X = 1\nY = 2'))
    expect(docText()).toContain('Prose stays.')
    expect(docText()).toContain('after')
    ok(dir, 'press', 'Mod+Z')
    await until(docText, (text) => text.includes('x = 1\ny = 2'))
  })

  it('says how to set one up when the language has no formatter', async () => {
    await addNotes({ 'Fmt/Rust.md': '```rust\nfn main(){}\n```\n' })
    await open('Fmt/Rust.md', 1)
    ok(dir, 'run', 'format-code-block')
    await until(toasts, (list) => list.some((t) => /No formatter.*rust.*Settings/.test(t.message)))
  })

  it('leaves the code alone and shows what the formatter said when it fails', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeFormatters: { python: "echo 'cannot parse line 1' >&2; exit 3" } }))
    await open('Fmt/Py.md', 3)
    ok(dir, 'run', 'format-code-block')
    await until(toasts, (list) => list.some((t) => t.tone === 'error' && t.message.includes('cannot parse line 1')))
    expect(docText()).toContain('x = 1\ny = 2')
  })

  it('asks for the caret in a block when it is outside one', async () => {
    await open('Fmt/Py.md', 0)
    ok(dir, 'run', 'format-code-block')
    await until(toasts, (list) => list.some((t) => t.message.includes('Put the caret in a code block')))
  })
})

describe('15. the variables a session holds', () => {
  it('lists the names, types and values in the running Python session, and follows the next run', async () => {
    await addNotes({ 'Vars/Py.md': '---\nnotebook: true\n---\n\n```python\nx = 41 + 1\nnames = ["a", "b"]\n```\n\n```python\nx = "changed"\n```\n' })
    await open('Vars/Py.md', 5)
    ok(dir, 'run', 'code-inspector')
    ok(dir, 'run', 'run-code-block')
    const rows = (): string[] => evalIn("[...document.querySelectorAll('.session-vars__row')].map((r) => r.innerText.replace(/\\s+/g, ' ').trim())")
    await until(rows, (list) => list.some((r) => r === 'x int 42'), 30_000)
    expect(rows()).toContain("names list ['a', 'b']")
    ok(dir, 'call', 'openNote', JSON.stringify('Vars/Py.md'), JSON.stringify({ keep: true, line: 10 }))
    ok(dir, 'run', 'run-code-block')
    await until(rows, (list) => list.some((r) => r === "x str 'changed'"), 30_000)
  }, 60_000)
})

describe('15b. a notebook note renamed (decision 169)', () => {
  it('keeps its blocks’ output and its session, as its tab does', async () => {
    await addNotes({ 'Moves/Draft.md': '---\nnotebook: true\n---\n\n```python\nx = 41\nprint(x + 1)\n```\n\n```python\nprint(x)\n```\n' })
    await open('Moves/Draft.md', 5)
    ok(dir, 'run', 'run-code-block')
    const outputs = (): string[] =>
      evalIn("[...document.querySelectorAll('.panes__pane[data-active=\"true\"] .cm-run__out')].map((out) => (out.hidden ? '' : out.textContent))")
    await until(outputs, (shown) => shown[0] === '42\n', 30_000)
    ok(dir, 'call', 'renameNote', '"Moves/Draft.md"', '"Plan"')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Moves/Plan.md')
    await until(outputs, (shown) => shown[0] === '42\n', 10_000)
    ok(dir, 'call', 'openNote', JSON.stringify('Moves/Plan.md'), JSON.stringify({ keep: true, line: 10 }))
    ok(dir, 'run', 'run-code-block')
    await until(outputs, (shown) => shown[1] === '41\n', 30_000)
  }, 60_000)
})

describe('16. code and data files', () => {
  it('finds a code file with Go to file, opens it in an editor of its own, and saves what is typed', async () => {
    fs.writeFileSync(path.join(vault, 'script.py'), 'def f():\n    return 1\n')
    fs.writeFileSync(path.join(vault, 'data.csv'), 'a,b\n1,2\n')
    ok(dir, 'call', 'setQuickOpen', '0')
    ok(dir, 'type', 'script')
    await until(() => evalIn<string>("document.querySelector('[aria-label=\"Go to file\"] .palette__row')?.innerText ?? ''"), (text) => text.includes('script.py'))
    ok(dir, 'press', 'Enter')
    const shown = (): string => evalIn("document.querySelector('.text-file .cm-content')?.innerText ?? ''")
    await until(shown, (text) => text.includes('return 1'))
    expect(evalIn<string>("document.querySelector('.panes__pane[data-active=\"true\"] .tab[aria-selected=\"true\"]')?.innerText ?? ''")).toContain('script.py')
    ok(dir, 'click', 'css=.text-file .cm-content')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'type', '# saved')
    await until(() => fs.readFileSync(path.join(vault, 'script.py'), 'utf8'), (text) => text.endsWith('# saved'))
  })

  it('takes the keys when opened from Go to file, and goes to a line with Go to line (decision 161)', async () => {
    const LINES = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n') + '\n'
    fs.writeFileSync(path.join(vault, 'lines.txt'), LINES)
    const front = '.panes__pane[data-active="true"] .text-file'
    ok(dir, 'call', 'setQuickOpen', '0')
    ok(dir, 'type', 'lines.txt')
    await until(() => evalIn<string>("document.querySelector('[aria-label=\"Go to file\"] .palette__row')?.innerText ?? ''"), (text) => text.includes('lines.txt'))
    ok(dir, 'press', 'Enter')
    await until(() => evalIn<string>(`document.querySelector('${front} .cm-content')?.innerText ?? ''`), (text) => text.includes('line 20'))
    await until(() => evalIn<boolean>(`Boolean(document.activeElement?.closest('${front} .cm-content'))`), (inside) => inside)
    ok(dir, 'run', 'go-to-line')
    ok(dir, 'type', '12')
    await until(() => evalIn<string>("document.querySelector('[aria-label=\"Go to file\"] .palette__row')?.innerText ?? ''"), (text) => text.includes('Go to line 12'))
    ok(dir, 'press', 'Enter')
    await until(() => evalIn<string>(`document.querySelector('${front} .cm-activeLine')?.innerText ?? ''`), (text) => text === 'line 12')
    ok(dir, 'type', 'X')
    await until(() => fs.readFileSync(path.join(vault, 'lines.txt'), 'utf8'), (text) => text.includes('\nXline 12\n'))
  })

  it('opens a data file too, and the app’s and the vault’s settings files', async () => {
    ok(dir, 'call', 'setQuickOpen', '0')
    ok(dir, 'type', 'data.csv')
    await until(() => evalIn<string>("document.querySelector('[aria-label=\"Go to file\"] .palette__row')?.innerText ?? ''"), (text) => text.includes('data.csv'))
    ok(dir, 'press', 'Enter')
    const shown = (): string => evalIn("document.querySelector('.panes__pane[data-active=\"true\"] .text-file .cm-content')?.innerText ?? ''")
    await until(shown, (text) => text.includes('1,2'))
    ok(dir, 'run', 'open-settings-file')
    await until(shown, (text) => text.includes('"codeFormatters"'))
    ok(dir, 'run', 'open-vault-settings-file')
    await until(() => fs.existsSync(path.join(vault, '.stone', 'settings.json')), (made) => made)
    await until(shown, (text) => text.trim().startsWith('{'))
  })

  it('will not read or write a file outside the vault', async () => {
    const outside = path.join(dir, 'outside.txt')
    fs.writeFileSync(outside, 'private')
    const read = evalIn<string>(`await window.stone.files.read(${JSON.stringify(outside)}).then(() => 'read', (e) => e.message)`)
    expect(read).toMatch(/outside the vault/)
    const wrote = evalIn<string>(`await window.stone.files.write(${JSON.stringify(outside)}, 'x').then(() => 'wrote', (e) => e.message)`)
    expect(wrote).toMatch(/outside the vault/)
    expect(fs.readFileSync(outside, 'utf8')).toBe('private')
  })
})

describe('17. bracket colours and indent guides', () => {
  it('colours brackets by depth and draws a guide per indent in a code block', async () => {
    await addNotes({ 'Guides/Code.md': 'Prose (not code).\n\n```python\nf(a[0], {"k": (1)})\ndef g():\n    if x:\n        y\n```\n' })
    await open('Guides/Code.md', 0)
    const depths = (): string[] => evalIn("[...document.querySelectorAll('.cm-bracket')].map((b) => b.className.match(/cm-bracket-(\\d)/)[1] + b.textContent)")
    await until(depths, (list) => list.length === 10)
    // The first line's pairs nest three deep; `g()` on the next is a pair of its own, at the top again.
    expect(depths()).toEqual(['0(', '1[', '1]', '1{', '2(', '2)', '1}', '0)', '0(', '0)'])
    const guides = (): string[] => evalIn("[...document.querySelectorAll('.cm-guided')].map((l) => getComputedStyle(l).getPropertyValue('--guides').trim())")
    expect(guides()).toEqual(['1', '2'])
  })
})

describe('18. editing a selection with Claude', () => {
  const box = (): string => evalIn("document.querySelector('.inline-edit')?.innerText ?? ''")

  async function selectLine(relPath: string): Promise<void> {
    await open(relPath, 2)
    ok(dir, 'press', 'Home')
    ok(dir, 'press', 'Shift+End')
  }

  it('shows the rewrite as a diff, and puts it in place when accepted', async () => {
    await addNotes({ 'Claude/Fox.md': '# Fox\n\nthe quick brown fox\n\nleft alone\n' })
    await selectLine('Claude/Fox.md')
    ok(dir, 'run', 'edit-with-claude')
    await until(() => evalIn<boolean>("document.activeElement?.matches('.inline-edit input') ?? false"), (focused) => focused)
    ok(dir, 'type', '--into', 'css=.inline-edit input', 'make it slow')
    ok(dir, 'press', 'Enter')
    await until(() => evalIn<string>("[...document.querySelectorAll('.inline-edit ins')].map((e) => e.textContent).join('|')"), (text) => text === 'slow')
    expect(evalIn<string>("[...document.querySelectorAll('.inline-edit del')].map((e) => e.textContent).join('|')")).toBe('quick')
    const sent = fs.readFileSync(path.join(dir, 'claude-input.txt'), 'utf8')
    expect(sent).toContain('make it slow')
    expect(sent).toContain('the quick brown fox')
    expect(sent).not.toContain('left alone')
    ok(dir, 'click', 'css=.inline-edit .btn--primary')
    await until(docText, (text) => text.includes('the slow brown fox'))
    expect(box()).toBe('')
    ok(dir, 'press', 'Mod+Z')
    await until(docText, (text) => text.includes('the quick brown fox'))
  })

  it('leaves the text as it was when rejected', async () => {
    await selectLine('Claude/Fox.md')
    ok(dir, 'run', 'edit-with-claude')
    ok(dir, 'type', '--into', 'css=.inline-edit input', 'make it slow')
    ok(dir, 'press', 'Enter')
    await until(() => evalIn<number>("document.querySelectorAll('.inline-edit ins').length"), (n) => n > 0)
    ok(dir, 'press', 'Escape')
    await until(box, (text) => text === '')
    expect(docText()).toContain('the quick brown fox')
  })

  it('asks for a selection first', async () => {
    await open('Claude/Fox.md', 4)
    ok(dir, 'run', 'edit-with-claude')
    await until(toasts, (list) => list.some((t) => t.message.includes('Select the text')))
    expect(box()).toBe('')
  })
})
