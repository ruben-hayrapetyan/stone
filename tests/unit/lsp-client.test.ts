import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LanguageServers, type LspDiagnostic, type LspDoc } from '../../src/main/lsp'

const FAKE = path.resolve(__dirname, '../fixtures/fake-lsp.mjs')

let vault: string
let log: string
let servers: LanguageServers
let diagnostics: { notePath: string; langId: string; part: number | null; items: LspDiagnostic[] }[]
let problems: string[]

const command = (): string => `"${process.execPath}" "${FAKE}" "${log}"`
const doc = (text: string, notePath = 'Notes/A.md'): LspDoc => ({ vaultPath: vault, langId: 'python', command: command(), notePath, text })
const received = (): { method?: string; id?: unknown; result?: unknown }[] =>
  fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []
const until = async (check: () => boolean): Promise<void> => {
  for (let i = 0; i < 100 && !check(); i++) await new Promise((r) => setTimeout(r, 50))
  expect(check()).toBe(true)
}

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-lsp-'))
  log = path.join(vault, 'server-log.jsonl')
  diagnostics = []
  problems = []
  servers = new LanguageServers({
    diagnostics: (notePath, langId, items, part) => diagnostics.push({ notePath, langId, part, items }),
    problem: (_langId, message) => problems.push(message)
  })
})

afterEach(async () => {
  await servers.stopAll()
  fs.rmSync(vault, { recursive: true, force: true })
})

describe('LanguageServers', () => {
  it('starts the server once, introduces itself, and asks it for completions where the caret is', async () => {
    const options = await servers.complete(doc('\n\ngre\n'), { line: 2, character: 3 })
    expect(options).toEqual([
      { label: 'greet_world', type: 'function', detail: 'def greet_world(name: str)', insert: 'greet_world' },
      { label: 'greeting', type: 'variable', detail: undefined, insert: 'greeting' }
    ])
    // Its answers to what the server asked may come between these; they have no method.
    const methods = received().map((m) => m.method).filter(Boolean)
    expect(methods.slice(0, 3)).toEqual(['initialize', 'initialized', 'textDocument/didOpen'])
    const open = received().find((m) => m.method === 'textDocument/didOpen') as { params: { textDocument: { uri: string; languageId: string } } }
    expect(open.params.textDocument.uri).toBe(`file://${path.join(vault, 'Notes/A.md.py')}`)
    expect(open.params.textDocument.languageId).toBe('python')
  })

  it('answers what the server asks of it, so a server that waits for an answer goes on', async () => {
    await servers.sync(doc('x = 1'))
    await until(() => received().some((m) => m.id === 'ask-1'))
    expect(received().find((m) => m.id === 'ask-1')?.result).toEqual([null])
  })

  it('passes on the problems the server reports, by note and language', async () => {
    await servers.sync(doc('\nprint(undefined_name)\n'))
    await until(() => diagnostics.length > 0)
    expect(diagnostics.at(-1)).toEqual({
      notePath: 'Notes/A.md',
      langId: 'python',
      part: null,
      items: [{ line: 1, from: 6, toLine: 1, to: 20, severity: 'error', message: '"undefined_name" is not defined' }]
    })
  })

  it('shows one block of a language with no notebook as a copy of its own, and says which block its problems are in', async () => {
    await servers.sync({ ...doc('\n\nundefined_name;\n'), langId: 'c', part: 2 })
    await until(() => diagnostics.length > 0)
    const opened = received().filter((m) => m.method === 'textDocument/didOpen') as { params: { textDocument: { uri: string } } }[]
    expect(opened.map((m) => m.params.textDocument.uri)).toEqual([`file://${path.join(vault, 'Notes/A.md.2.c')}`])
    expect(diagnostics.at(-1)).toMatchObject({ notePath: 'Notes/A.md', langId: 'c', part: 2 })
  })

  it('sends a note’s text again only when it has changed, and keeps one server for many notes', async () => {
    await servers.sync(doc('a'))
    await servers.sync(doc('a'))
    await servers.sync(doc('b'))
    await servers.sync(doc('c', 'Notes/B.md'))
    await until(() => received().filter((m) => m.method?.startsWith('textDocument/did')).length === 3)
    expect(received().map((m) => m.method).filter((m) => m?.startsWith('textDocument/did') || m === 'initialize')).toEqual([
      'initialize',
      'textDocument/didOpen',
      'textDocument/didChange',
      'textDocument/didOpen'
    ])
  })

  it('reads a hover and a signature as text', async () => {
    expect(await servers.hover(doc('greet_world()'), { line: 0, character: 3 })).toBe('**greet_world** says hello')
    expect(await servers.hover(doc('   '), { line: 0, character: 1 })).toBeNull()
    expect(await servers.signature(doc('greet_world(1, '), { line: 0, character: 15 })).toEqual({
      before: 'greet_world(name: str, ',
      active: 'times: int',
      after: ')'
    })
  })

  it('says once that a server is not installed, and answers with nothing rather than failing', async () => {
    const missing = { ...doc('x'), command: 'stone-no-such-language-server --stdio' }
    expect(await servers.complete(missing, { line: 0, character: 1 })).toEqual([])
    expect(await servers.hover(missing, { line: 0, character: 1 })).toBeNull()
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/stone-no-such-language-server was not found/)
  })

  it('says once that a server stopped as it started, and does not start it again on every key', async () => {
    const starts = path.join(vault, 'starts.txt')
    const crashing = path.join(vault, 'crashing.mjs')
    fs.writeFileSync(crashing, `import fs from 'node:fs'; fs.appendFileSync(${JSON.stringify(starts)}, 'start\\n'); process.exit(1)`)
    const broken = { ...doc('x'), command: `"${process.execPath}" "${crashing}"` }
    for (let i = 0; i < 3; i++) expect(await servers.complete(broken, { line: 0, character: 1 })).toEqual([])
    expect(fs.readFileSync(starts, 'utf8')).toBe('start\n')
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/stopped as soon as it started \(exit code 1\), so python blocks have no language server/)
  })

  it('says goodbye to every server when stopped, and waits until it has gone', async () => {
    await servers.sync(doc('x'))
    await servers.stopAll()
    expect(received().map((m) => m.method).filter(Boolean).slice(-2)).toEqual(['shutdown', 'exit'])
  })

  it('stops a server that will not leave when asked', async () => {
    const stubborn = path.join(vault, 'stubborn.mjs')
    // Answers initialize, then ignores everything, shutdown and exit included.
    fs.writeFileSync(
      stubborn,
      `process.stdin.once('data', (c) => { const id = JSON.parse(c.toString().split('\\r\\n\\r\\n')[1]).id; const b = JSON.stringify({ jsonrpc: '2.0', id, result: { capabilities: {} } }); process.stdout.write('Content-Length: ' + Buffer.byteLength(b) + '\\r\\n\\r\\n' + b) }); setInterval(() => {}, 1000)`
    )
    await servers.sync({ ...doc('x'), command: `"${process.execPath}" "${stubborn}"` })
    const started = Date.now()
    await servers.stopAll()
    expect(Date.now() - started).toBeLessThan(3000)
  })
})

describe('LanguageServers, going to code and changing it', () => {
  const LIB = path.resolve(__dirname, '../fixtures/fake-lib/builtins.py')
  const note = '\ntotal = 1\nprint(total)\n'
  const summary = (files: { target: unknown; edits: unknown[]; seen: string | null }[]) =>
    files.map((file) => ({ target: file.target, edits: file.edits.length, seen: file.seen }))

  it('finds where a name is defined in the same note, by the line it is on', async () => {
    expect(await servers.definition(doc(note), { line: 2, character: 7 })).toEqual([
      { target: { kind: 'note', notePath: 'Notes/A.md' }, line: 1, character: 0, text: 'total = 1', context: null }
    ])
  })

  it('finds a definition outside the vault, with the lines around it to show', async () => {
    expect(await servers.definition(doc(note), { line: 2, character: 2 })).toEqual([
      {
        target: { kind: 'outside', path: LIB },
        line: 0,
        character: 4,
        text: 'def print(*values):',
        context: { first: 0, lines: ['def print(*values):', '    """Writes the values to standard output."""', '    ...', '', 'total = 0', ''] }
      }
    ])
  })

  it('finds every reference to a name, each with its line', async () => {
    const places = await servers.references(doc(note), { line: 1, character: 1 })
    expect(places.map((place) => [place.line, place.character, place.text])).toEqual([
      [1, 0, 'total = 1'],
      [2, 6, 'print(total)']
    ])
  })

  it('renames across every document the server knows, saying which are notes, files in the vault, or outside it', async () => {
    fs.writeFileSync(path.join(vault, 'helpers.py'), 'total = 3\n')
    await servers.sync(doc('\ntotal = 2\n', 'Notes/B.md'))
    const result = await servers.rename(doc(note), { line: 1, character: 1 }, 'amount')
    expect(result.skipped).toBe(0)
    expect(summary(result.files)).toEqual(
      expect.arrayContaining([
        { target: { kind: 'note', notePath: 'Notes/A.md' }, edits: 2, seen: note },
        { target: { kind: 'note', notePath: 'Notes/B.md' }, edits: 1, seen: '\ntotal = 2\n' },
        { target: { kind: 'file', relPath: 'helpers.py' }, edits: 1, seen: null },
        { target: { kind: 'outside', path: LIB }, edits: 1, seen: null }
      ])
    )
    expect(result.files).toHaveLength(4)
  })

  it('offers the server’s fixes for a problem, preferred first, telling it about the problem', async () => {
    const broken = doc('\nprint(undefined_name)\n')
    await servers.sync(broken)
    await until(() => diagnostics.length > 0)
    const actions = await servers.codeActions(broken, { start: { line: 1, character: 8 }, end: { line: 1, character: 8 } })
    expect(actions.map((a) => a.title)).toEqual(['Define undefined_name', 'Say hello first', 'Use None instead'])
    const asked = received().find((m) => m.method === 'textDocument/codeAction') as unknown as { params: { context: { diagnostics: unknown[] } } }
    expect(asked.params.context.diagnostics).toHaveLength(1)
  })

  it('carries out a fix that comes with its edit, one it must ask for, and one the server makes by command', async () => {
    const broken = doc('\nprint(undefined_name)\n')
    await servers.sync(broken)
    await until(() => diagnostics.length > 0)
    const actions = await servers.codeActions(broken, { start: { line: 1, character: 8 }, end: { line: 1, character: 8 } })
    const edits = async (title: string) => (await servers.runAction(broken, actions.find((a) => a.title === title)!.action)).files[0].edits
    expect(await edits('Define undefined_name')).toEqual([{ range: { start: { line: 1, character: 0 }, end: { line: 1, character: 0 } }, newText: 'undefined_name = None\n' }])
    expect(await edits('Use None instead')).toEqual([{ range: { start: { line: 1, character: 6 }, end: { line: 1, character: 20 } }, newText: 'None' }])
    expect(await edits('Say hello first')).toEqual([{ range: { start: { line: 1, character: 0 }, end: { line: 1, character: 0 } }, newText: 'print("hello")\n' }])
    expect(received().find((m) => m.id === 'ask-edit-1')?.result).toEqual({ applied: true })
  })

  it('formats a block’s code as a document of its own, and closes it after', async () => {
    // The close is a notification sent after the reply; under load it reached the log after this read it.
    const slowToLogClose = { ...doc(note), command: `${command()} textDocument/didClose` }
    expect(await servers.format(slowToLogClose, 'x=1\ny  =  2\n')).toBe('x = 1\ny = 2\n')
    const closes = () => received().filter((m) => m.method === 'textDocument/didClose') as unknown as { params: { textDocument: { uri: string } } }[]
    await until(() => closes().length > 0)
    const closed = closes()
    expect(closed.map((m) => path.basename(m.params.textDocument.uri))).toEqual(['A.md.format.py'])
  })
})
