import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { LanguageServers, type LspDiagnostic, type LspDoc } from '../../src/main/lsp'

const FAKE = path.resolve(__dirname, '../fixtures/fake-lsp.mjs')

let vault: string
let log: string
let servers: LanguageServers
let diagnostics: { notePath: string; langId: string; items: LspDiagnostic[] }[]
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
    diagnostics: (notePath, langId, items) => diagnostics.push({ notePath, langId, items }),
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
      items: [{ line: 1, from: 6, toLine: 1, to: 20, severity: 'error', message: '"undefined_name" is not defined' }]
    })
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
