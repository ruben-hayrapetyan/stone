/**
 * Going to code and changing it through a language server, in a note's code
 * blocks (PROGRESS.md decision 100): definition, references, rename, quick
 * fixes and formatting, against the fake server in tests/fixtures.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const lspLog = path.join(dir, 'lsp-log.jsonl')
const FAKE_LSP = path.resolve(__dirname, '../fixtures/fake-lsp.mjs')
const LIB = path.resolve(__dirname, '../fixtures/fake-lib/builtins.py')
const lspCommand = `"${process.execPath}" "${FAKE_LSP}" "${lspLog}"`

const MAIN = 'Main\n\n```python\ntotal = 1\nprint(total)\nprint(undefined_name)\n```\n'
const OTHER = 'The other total.\n\n```python\ntotal = 2\n```\n'
const libBefore = fs.readFileSync(LIB, 'utf8')

beforeAll(() => {
  writeVault(vault, { 'Code/Main.md': MAIN, 'Code/Other.md': OTHER, 'helpers.py': 'total = 3\n' })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ languageServers: true, languageServerCommands: { python: lspCommand } }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
  selection: { from: number; to: number; line: number } | null
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc
const read = (relPath: string): string => fs.readFileSync(path.join(vault, relPath), 'utf8')
const editor = '.panes__pane[data-active="true"] .cm-editor'

/** The offset of a line (0-based) and column in the note in front. */
function offset(line: number, column: number): number {
  const lines = doc().content.split('\n')
  return lines.slice(0, line).reduce((sum, text) => sum + text.length + 1, 0) + column
}

async function open(relPath: string): Promise<void> {
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true }))
  await until(() => doc(), (d) => d.relPath === relPath && d.content !== null)
}

function caretAt(line: number, column: number): void {
  ok(dir, 'select', String(offset(line, column)))
}

const listed = (): string[] => evalIn(`[...document.querySelectorAll('.cm-lsp-list__item')].map((item) => item.innerText.replace(/\\s+/g, ' ').trim())`)

describe('going to code', () => {
  it('goes to where a name is defined in the note, with F12', async () => {
    await open('Code/Main.md')
    // The server has to have seen the note first; problems coming back say it has.
    await until(() => evalIn<number>(`document.querySelectorAll('${editor} .cm-lsp-error').length`), (n) => n === 1, 15_000)
    caretAt(4, 8)
    ok(dir, 'press', 'F12')
    await until(() => doc().selection?.from, (from) => from === offset(3, 0), 10_000)
  })

  it('shows a definition outside the vault in a read-only peek under the cursor, gone on Escape', async () => {
    caretAt(4, 2)
    ok(dir, 'press', 'F12')
    const peek = (): string => evalIn(`document.querySelector('.cm-lsp-peek')?.innerText ?? ''`)
    await until(peek, (text) => text.includes('def print(*values):') && text.includes('builtins.py:1 '), 10_000)
    expect(peek()).toContain('/tests/fixtures/fake-lib')
    expect(doc().selection?.from).toBe(offset(4, 2))
    ok(dir, 'press', 'Escape')
    await until(peek, (text) => text === '')
  })

  it('goes to a definition on a Mod-click', async () => {
    caretAt(0, 0)
    const point = evalIn<string>(`(() => {
      const line = [...document.querySelectorAll('${editor} .cm-line')].find((l) => l.textContent === 'print(total)')
      const text = [...line.querySelectorAll('*'), line].flatMap((n) => [...n.childNodes]).find((n) => n.nodeType === 3 && n.textContent.includes('total'))
      const range = document.createRange()
      range.setStart(text, text.textContent.indexOf('total') + 1)
      range.setEnd(text, text.textContent.indexOf('total') + 2)
      const r = range.getBoundingClientRect()
      return Math.round(r.left + r.width / 2) + ',' + Math.round(r.top + r.height / 2)
    })()`)
    ok(dir, 'click', point, '--mods', 'Mod')
    await until(() => doc().selection?.from, (from) => from === offset(3, 0), 10_000)
  })

  it('lists every reference with Shift-F12, and goes to the one picked', async () => {
    caretAt(3, 1)
    ok(dir, 'press', 'Shift+F12')
    await until(listed, (items) => items.length === 2, 10_000)
    expect(listed()).toEqual(['Ln 4 total = 1', 'Ln 5 print(total)'])
    ok(dir, 'press', 'ArrowDown')
    ok(dir, 'press', 'Enter')
    await until(() => doc().selection?.from, (from) => from === offset(4, 6))
    await until(listed, (items) => items.length === 0)
  })
})

describe('a hover (decision 156)', () => {
  it('reads the server’s Markdown, so bold text is bold and no asterisks show', async () => {
    await open('Code/Main.md')
    // The middle of the first `total`, a token of its own in the drawn code, since a hover needs a point on the screen.
    const at = evalIn<{ x: number; y: number }>(`(() => {
      const walk = document.createTreeWalker(document.querySelector('${editor} .cm-content'), NodeFilter.SHOW_TEXT)
      while (walk.nextNode() && walk.currentNode.data !== 'total');
      const range = document.createRange()
      range.setStart(walk.currentNode, 1)
      range.setEnd(walk.currentNode, 3)
      const r = range.getBoundingClientRect()
      return { x: Math.round((r.left + r.right) / 2), y: Math.round((r.top + r.bottom) / 2) }
    })()`)
    ok(dir, 'hover', `${at.x},${at.y}`)
    await until(() => evalIn<string>(`document.querySelector('.cm-lsp-hover')?.innerHTML ?? ''`), (html) => html !== '', 10_000)
    expect(evalIn<string>(`document.querySelector('.cm-lsp-hover').innerHTML`)).toBe('<div class="cm-lsp-hover__text"><strong>total</strong> says hello</div>')
  })
})

describe('the server’s problems among the note’s (decision 158)', () => {
  const rows = (): string[] =>
    evalIn(
      `[...document.querySelectorAll('.problems__row')].map((r) => r.closest('.problems__note').querySelector('.problems__title').textContent + ' | ' + r.querySelector('.problems__where').textContent + ' | ' + r.querySelector('.problems__message').textContent)`
    )
  const message = (): string => evalIn("document.querySelector('.cm-problem-peek')?.textContent ?? ''")

  it('lists them in the Problems panel and counts them in the status bar', async () => {
    await open('Code/Main.md')
    ok(dir, 'run', 'show-problems')
    await until(rows, (r) => r.includes('Main | Ln 6 | "undefined_name" is not defined'), 10_000)
    await until(() => evalIn<string>(`document.querySelector('.status-bar__problems')?.getAttribute('aria-label') ?? ''`), (label) => label.startsWith('1 error'))
  })

  it('goes to one with F8, saying what it is', async () => {
    ok(dir, 'click', `css=${editor} .cm-content`)
    caretAt(0, 0)
    ok(dir, 'press', 'F8')
    await until(() => doc().selection, (selection) => selection?.line === 6)
    const selection = doc().selection!
    expect(doc().content.slice(selection.from, selection.to)).toBe('undefined_name')
    await until(message, (m) => m === '"undefined_name" is not defined')
  })
})

describe('changing code', () => {
  it('renames with F2 here, in another note the server has seen, and in a file in the vault, but never outside it', async () => {
    await open('Code/Other.md')
    await new Promise((done) => setTimeout(done, 1000))
    await open('Code/Main.md')
    caretAt(3, 1)
    ok(dir, 'press', 'F2')
    await until(() => evalIn<string>(`document.querySelector('.modal--prompt input')?.value ?? ''`), (value) => value === 'total')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'amount')
    ok(dir, 'press', 'Enter')
    await until(() => doc().content, (text) => text.includes('amount = 1\nprint(amount)'), 10_000)
    await until(() => read('Code/Other.md'), (text) => text === 'The other total.\n\n```python\namount = 2\n```\n', 10_000)
    expect(read('helpers.py')).toBe('amount = 3\n')
    expect(fs.readFileSync(LIB, 'utf8')).toBe(libBefore)
    const toasts = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((t) => t.message)
    await until(toasts, (list) => list.includes('Changed 4 places in 3 files. Left out: 1 file outside the vault.'))
  })

  it('undoes the rename in this note in one step', async () => {
    ok(dir, 'press', 'Mod+Z')
    await until(() => doc().content, (text) => text === MAIN)
  })

  it('offers the quick fixes for a problem with Mod-., and makes the one picked', async () => {
    await until(() => evalIn<number>(`document.querySelectorAll('${editor} .cm-lsp-error').length`), (n) => n === 1, 15_000)
    caretAt(5, 8)
    ok(dir, 'press', 'Mod+.')
    await until(listed, (items) => items.length === 3, 10_000)
    expect(listed()).toEqual(['Define undefined_name', 'Say hello first', 'Use None instead'])
    ok(dir, 'click', 'css=.cm-lsp-list__item >> text=Say hello first')
    await until(() => doc().content, (text) => text.includes('print(total)\nprint("hello")\nprint(undefined_name)'), 10_000)
    caretAt(6, 8)
    ok(dir, 'press', 'Mod+.')
    await until(listed, (items) => items.length === 3, 10_000)
    ok(dir, 'click', 'css=.cm-lsp-list__item >> text=Use None instead')
    await until(() => doc().content, (text) => text.includes('print("hello")\nprint(None)\n'), 10_000)
  })

  it('formats a block through the server when no formatter is set for its language', async () => {
    await addNotesTo(dir, vault, { 'Code/Messy.md': '```python\nx=1\ny  =  2\n```\n' })
    await open('Code/Messy.md')
    caretAt(1, 0)
    ok(dir, 'run', 'format-code-block')
    await until(() => doc().content, (text) => text === '```python\nx = 1\ny = 2\n```\n', 10_000)
  })
})
