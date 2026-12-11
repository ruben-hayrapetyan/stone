/**
 * Batch D of the VS Code features (PROGRESS.md): running code on another
 * machine over SSH, language servers in code blocks, and a debugger, driven
 * in the real app. The host, the servers and the debug adapter are scripts in
 * the throwaway folder, so nothing here leaves the machine.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
const bin = path.join(dir, 'bin')
const sshLog = path.join(dir, 'ssh-args.txt')
const lspLog = path.join(dir, 'lsp-log.jsonl')
const FAKE_LSP = path.resolve(__dirname, '../fixtures/fake-lsp.mjs')
const lspCommand = `"${process.execPath}" "${FAKE_LSP}" "${lspLog}"`
const dapLog = path.join(dir, 'dap-log.jsonl')
const FAKE_DAP = path.resolve(__dirname, '../fixtures/fake-dap.mjs')
const dapCommand = `"${process.execPath}" "${FAKE_DAP}" "${dapLog}"`

beforeAll(() => {
  fs.mkdirSync(bin)
  // Stands in for the host: records how it was called, then runs the remote command here.
  fs.writeFileSync(
    path.join(bin, 'ssh'),
    `#!/bin/sh\nprintf '%s\\n' "$@" > "${sshLog}"\nfor a; do last=$a; done\nexec /bin/sh -c "$last"\n`,
    { mode: 0o755 }
  )
  process.env.PATH = `${bin}:${process.env.PATH}`
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

async function open(relPath: string, line?: number): Promise<void> {
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify({ keep: true, ...(line === undefined ? {} : { line }) }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
}

describe('19. running code on another machine', () => {
  // The run area of the note in front; another tab's editor may still be in the page.
  const inFront = ".panes__pane[data-active=\"true\"] .cm-run"
  const runText = (): string => evalIn(`document.querySelector('${inFront}')?.innerText ?? ''`)
  const note = (): string => evalIn(`document.querySelector('${inFront} .cm-run__note')?.innerText ?? ''`)

  it('sends the block to the host set in Settings and shows what it printed there', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeHost: 'devbox' }))
    await addNotes({ 'Remote/Bash.md': '---\nnotebook: true\n---\n\n```bash\necho "remote-$((40 + 2)) in $(basename "$PWD" | cut -c1-3)"\n```\n' })
    await open('Remote/Bash.md', 5)
    ok(dir, 'run', 'run-code-block')
    await until(runText, (text) => text.includes('remote-42 in tmp'), 15_000)
    const args = fs.readFileSync(sshLog, 'utf8').split('\n')
    expect(args.slice(0, 4)).toEqual(['-o', 'BatchMode=yes', '--', 'devbox'])
    // A notebook's blocks still run, one at a time, on the host; the line under the block says where.
    await until(note, (text) => text.includes('devbox'))
  })

  it('runs here again once the host is cleared', async () => {
    fs.rmSync(sshLog)
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeHost: '' }))
    await addNotes({ 'Remote/Here.md': '```bash\necho here-$((1 + 1))\n```\n' })
    await open('Remote/Here.md', 1)
    ok(dir, 'run', 'run-code-block')
    await until(runText, (text) => text.includes('here-2'), 15_000)
    expect(fs.existsSync(sshLog)).toBe(false)
  })

  it('says what is wrong with a host that is not one', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeHost: '-oProxyCommand=x' }))
    await open('Remote/Here.md', 1)
    ok(dir, 'run', 'run-code-block')
    await until(runText, (text) => text.includes('is not a host'), 15_000)
    expect(fs.existsSync(sshLog)).toBe(false)
    ok(dir, 'call', 'updateSettings', JSON.stringify({ codeHost: '' }))
  })
})

describe('20. language servers in code blocks', () => {
  const marks = (): { text: string; title: string }[] =>
    evalIn("[...document.querySelectorAll('.note[data-focused=\"true\"] .cm-lsp-error')].map((m) => ({ text: m.textContent, title: m.title }))")
  const lspNote = 'Prose that says undefined_name is left alone.\n\n```python\nprint(undefined_name)\nx = \n```\n'

  it('starts no server while they are off, which they are until turned on', async () => {
    await addNotes({ 'Lsp/Off.md': lspNote })
    await open('Lsp/Off.md', 3)
    await new Promise((r) => setTimeout(r, 1500))
    expect(marks()).toEqual([])
    expect(fs.existsSync(lspLog)).toBe(false)
  })

  it('marks the problems the server finds in a block, and none in the prose around it', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ languageServers: true, languageServerCommands: { python: lspCommand } }))
    await addNotes({ 'Lsp/On.md': lspNote })
    await open('Lsp/On.md', 3)
    await until(marks, (list) => list.length === 1, 15_000)
    expect(marks()).toEqual([{ text: 'undefined_name', title: '"undefined_name" is not defined' }])
    const opened = fs.readFileSync(lspLog, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.method === 'textDocument/didOpen')
    expect(opened.params.textDocument.text.split('\n')).toEqual(['', '', '', 'print(undefined_name)', 'x = ', '', ''])
  })

  it('offers the server’s completions as you type, and puts in the one chosen', async () => {
    await open('Lsp/On.md', 4)
    ok(dir, 'press', 'End')
    ok(dir, 'type', 'gre')
    const list = (): string => evalIn("document.querySelector('.cm-tooltip-autocomplete')?.innerText ?? ''")
    await until(list, (text) => text.includes('greet_world') && text.includes('greeting'), 10_000)
    ok(dir, 'press', 'Enter')
    await until(() => ok(dir, 'doc').content as string, (text) => text.includes('x = greet_world'))
  })

  it('shows the signature of the call being typed, with the parameter being typed in bold', async () => {
    ok(dir, 'type', '(')
    const shown = (): { all: string; bold: string } =>
      evalIn("(() => { const t = document.querySelector('.cm-lsp-signature'); return { all: t?.innerText ?? '', bold: t?.querySelector('b')?.innerText ?? '' } })()")
    await until(shown, (s) => s.all === 'greet_world(name: str, times: int)' && s.bold === 'name: str', 10_000)
    ok(dir, 'type', '1, ')
    await until(shown, (s) => s.bold === 'times: int', 10_000)
    ok(dir, 'type', ')')
    await until(shown, (s) => s.all === '')
  })

  it('shows what the server says about a name under the pointer', async () => {
    const point = evalIn<string>(`(() => {
      const line = [...document.querySelectorAll('.note[data-focused="true"] .cm-line')].find((l) => l.textContent.startsWith('print('))
      const range = document.createRange()
      const text = [...line.querySelectorAll('*'), line].flatMap((n) => [...n.childNodes]).find((n) => n.nodeType === 3 && n.textContent.includes('print'))
      range.setStart(text, text.textContent.indexOf('print') + 2)
      range.setEnd(text, text.textContent.indexOf('print') + 3)
      const r = range.getBoundingClientRect()
      return Math.round(r.left + r.width / 2) + ',' + Math.round(r.top + r.height / 2)
    })()`)
    const said = (): string => evalIn<string>("document.querySelector('.cm-lsp-hover')?.innerText ?? ''")
    // As a person would: onto the word from beside it, and again if a busy machine dropped the first move.
    const [x, y] = point.split(',').map(Number)
    for (let attempt = 0; attempt < 3 && !said().includes('says hello'); attempt++) {
      for (const dx of [-30, -15, 0]) ok(dir, 'hover', `${x + dx},${y}`)
      await until(said, (text) => text.includes('says hello'), 4000).catch(() => undefined)
    }
    // The server writes Markdown, read as such since decision 156: bold, with no asterisks left.
    expect(said()).toBe('print says hello')
    expect(evalIn<string>("document.querySelector('.cm-lsp-hover strong')?.textContent ?? ''")).toBe('print')
  })

  it('says once that a server is not installed', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ languageServerCommands: { python: 'stone-no-such-server --stdio' } }))
    await addNotes({ 'Lsp/Missing.md': '```python\nx = 1\n```\n' })
    await open('Lsp/Missing.md', 1)
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' + 1')
    const told = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((t) => t.message).filter((m) => m.includes('stone-no-such-server was not found'))
    await until(told, (list) => list.length === 1, 15_000)
    ok(dir, 'type', ' + 2')
    await new Promise((r) => setTimeout(r, 1500))
    expect(told()).toHaveLength(1)
    ok(dir, 'call', 'updateSettings', JSON.stringify({ languageServers: false }))
  })

  it('is turned on, and a command typed a word at a time, in Settings, under Code', async () => {
    const settings = (): Record<string, unknown> => ok(dir, 'state', 'settings').settings as Record<string, unknown>
    ok(dir, 'run', 'settings')
    ok(dir, 'click', 'css=[aria-label="Language servers"]')
    await until(() => settings().languageServers, (on) => on === true)
    ok(dir, 'click', 'css=[aria-label="Command that starts the Python language server"]')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'pylsp --check')
    await until(() => (settings().languageServerCommands as Record<string, string>).python, (cmd) => cmd === 'pylsp --check')
    // The formatter and runner fields take a command typed the same way.
    ok(dir, 'click', 'css=[aria-label="Command that formats a Python block"]')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'black -q -')
    await until(() => (settings().codeFormatters as Record<string, string>).python, (cmd) => cmd === 'black -q -')
    ok(dir, 'click', 'css=[aria-label="Command that runs a Python block"]')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'python3 -u')
    await until(() => (settings().codeRunners as Record<string, string>).python, (cmd) => cmd === 'python3 -u')
    ok(dir, 'press', 'Escape')
    ok(dir, 'call', 'updateSettings', JSON.stringify({ languageServers: false, codeFormatters: {}, codeRunners: {} }))
  })
})

describe('21. debugging a code block', () => {
  const NOTE = 'Prose first.\n\n```python\na = 1\nb = a + 1\nprint(a + b)\nc = "done"\n```\n'
  const inFront = '.panes__pane[data-active="true"]'
  const breakpoints = (): string[] => evalIn(`[...document.querySelectorAll('${inFront} .cm-breakpoint')].map((l) => l.textContent)`)
  const pausedLine = (): string => evalIn(`document.querySelector('${inFront} .cm-debug-paused')?.textContent ?? ''`)
  const status = (): string => evalIn("document.querySelector('.debug-bar__status')?.innerText ?? ''")
  const variables = (): string[] => evalIn("[...document.querySelectorAll('.debug-bar__var')].map((r) => r.innerText.replace(/\\s+/g, ' ').trim())")
  const output = (): string => evalIn("document.querySelector('.debug-bar__output')?.innerText ?? ''")
  const toasts = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((t) => t.message)

  it('puts a breakpoint on a line of a block with F9, takes it off again, and puts none in prose', async () => {
    await addNotes({ 'Debug/Sum.md': NOTE })
    await open('Debug/Sum.md', 5)
    ok(dir, 'press', 'F9')
    await until(breakpoints, (list) => list.length === 1)
    expect(breakpoints()).toEqual(['print(a + b)'])
    ok(dir, 'press', 'F9')
    await until(breakpoints, (list) => list.length === 0)
    await open('Debug/Sum.md', 0)
    ok(dir, 'press', 'F9')
    await until(toasts, (list) => list.some((m) => m.includes('Breakpoints go on a line of code in a block')))
    expect(breakpoints()).toEqual([])
  })

  it('stops at the breakpoint with F5, marks the line, and lists the names it holds by then', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ debugAdapters: { python: dapCommand } }))
    await open('Debug/Sum.md', 5)
    ok(dir, 'press', 'F9')
    ok(dir, 'press', 'F5')
    await until(status, (text) => text.includes('Paused on line 3 of the block'), 15_000)
    expect(pausedLine()).toBe('print(a + b)')
    expect(variables()).toEqual(['a number 1', 'b number 2'])
  })

  it('steps over a line with F10, and goes on to the end with F5, showing what the block printed', async () => {
    ok(dir, 'press', 'F10')
    await until(pausedLine, (line) => line === 'c = "done"', 10_000)
    expect(output()).toContain('3')
    ok(dir, 'press', 'F5')
    await until(status, (text) => text.includes('Finished'), 10_000)
    expect(pausedLine()).toBe('')
    expect(output()).toContain('3')
  })

  it('stops the program with Shift+F5', async () => {
    fs.rmSync(dapLog, { force: true })
    await open('Debug/Sum.md', 5)
    ok(dir, 'press', 'F5')
    await until(status, (text) => text.includes('Paused on line 3'), 15_000)
    ok(dir, 'press', 'Shift+F5')
    await until(status, (text) => text.includes('Stopped'), 10_000)
    expect(pausedLine()).toBe('')
    expect(fs.readFileSync(dapLog, 'utf8')).toContain('"command":"disconnect"')
    ok(dir, 'click', 'css=.debug-bar [aria-label="Close the debugger"]')
    await until(status, (text) => text === '')
  })

  it('takes the adapter’s command from Settings, under Code, and says how to install one that is not there', async () => {
    ok(dir, 'run', 'settings')
    ok(dir, 'click', 'css=[aria-label="Command that starts the Python debugger"]')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'stone-no-such-adapter --stdio')
    await until(() => (ok(dir, 'state', 'settings').settings.debugAdapters as Record<string, string>).python, (cmd) => cmd === 'stone-no-such-adapter --stdio')
    ok(dir, 'press', 'Escape')
    await open('Debug/Sum.md', 5)
    ok(dir, 'press', 'F5')
    await until(status, (text) => text.includes('did not start') && text.includes('pip install debugpy'), 15_000)
    ok(dir, 'click', 'css=.debug-bar [aria-label="Close the debugger"]')
  })

  it('says there is no debugger for a language with none, and asks for the caret in a block', async () => {
    await addNotes({ 'Debug/Rust.md': '```rust\nfn main() {}\n```\n' })
    await open('Debug/Rust.md', 1)
    ok(dir, 'press', 'F5')
    await until(toasts, (list) => list.some((m) => m.includes('There is no debugger for rust blocks')))
    await open('Debug/Sum.md', 0)
    ok(dir, 'press', 'F5')
    await until(toasts, (list) => list.some((m) => m.includes('Put the caret in a code block to debug it')))
    expect(status()).toBe('')
    ok(dir, 'call', 'updateSettings', JSON.stringify({ debugAdapters: {} }))
  })
})
