#!/usr/bin/env node
/**
 * A language server for tests: it speaks LSP over stdio, answers with fixed
 * replies, logs every message it receives to the file named first on its
 * command line, and reports a problem on any line that says `undefined_name`.
 * It finds definitions, references and renames by matching whole words, and
 * defines `print` in a library outside any vault (`fake-lib/builtins.py`).
 * Methods named second on its command line, comma-separated, are logged late,
 * as a server under load would, so a test cannot pass by reading too soon.
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const LIB = fileURLToPath(new URL('./fake-lib/builtins.py', import.meta.url))
let root = ''
let nextAsk = 1
const waiting = new Map()

const log = process.argv[2]
const late = new Set((process.argv[3] ?? '').split(',').filter(Boolean))
const LATE_MS = 300
const docs = new Map()
let buffer = Buffer.alloc(0)

function send(message) {
  const body = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...message }))
  process.stdout.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body]))
}

function wordAt(uri, { line, character }) {
  const text = (docs.get(uri) ?? '').split('\n')[line] ?? ''
  const left = /\w*$/.exec(text.slice(0, character))[0]
  const right = /^\w*/.exec(text.slice(character))[0]
  return left + right
}

function occurrences(text, word) {
  const found = []
  text.split('\n').forEach((line, n) => {
    for (const match of line.matchAll(new RegExp(`\\b${word}\\b`, 'g'))) {
      found.push({ start: { line: n, character: match.index }, end: { line: n, character: match.index + word.length } })
    }
  })
  return found
}

/** The documents a rename reaches: every one shown to it, a helpers.py at the root, and the library. */
function everyText() {
  const all = new Map(docs)
  const helpers = path.join(root, 'helpers.py')
  if (root && fs.existsSync(helpers)) all.set(pathToFileURL(helpers).href, fs.readFileSync(helpers, 'utf8'))
  all.set(pathToFileURL(LIB).href, fs.readFileSync(LIB, 'utf8'))
  return all
}

function ask(method, params, then) {
  const id = `ask-edit-${nextAsk++}`
  waiting.set(id, then)
  send({ id, method, params })
}

function tidy(text) {
  return text.split('\n').map((line) => line.replace(/\s*=\s*/, ' = ').trimEnd()).join('\n')
}

function publish(uri) {
  const diagnostics = []
  ;(docs.get(uri) ?? '').split('\n').forEach((text, line) => {
    const at = text.indexOf('undefined_name')
    if (at >= 0) {
      diagnostics.push({
        range: { start: { line, character: at }, end: { line, character: at + 14 } },
        severity: 1,
        message: '"undefined_name" is not defined'
      })
    }
  })
  send({ method: 'textDocument/publishDiagnostics', params: { uri, diagnostics } })
}

function handle(message) {
  const record = () => fs.appendFileSync(log, JSON.stringify(message) + '\n')
  if (log && late.has(message.method)) setTimeout(record, LATE_MS)
  else if (log) record()
  const { id, method, params } = message
  if (!method && waiting.has(id)) {
    waiting.get(id)(message.result)
    waiting.delete(id)
    return
  }
  if (method === 'initialize') {
    root = params.rootUri ? fileURLToPath(params.rootUri) : ''
    send({
      id,
      result: {
        capabilities: {
          textDocumentSync: 1,
          completionProvider: { triggerCharacters: ['.'] },
          hoverProvider: true,
          signatureHelpProvider: { triggerCharacters: ['(', ','] },
          definitionProvider: true,
          referencesProvider: true,
          renameProvider: true,
          codeActionProvider: { resolveProvider: true },
          documentFormattingProvider: true,
          executeCommandProvider: { commands: ['fake.greet'] }
        }
      }
    })
    // As real servers do: ask the client something, and expect an answer.
    send({ id: 'ask-1', method: 'workspace/configuration', params: { items: [{ section: 'python' }] } })
  } else if (method === 'textDocument/didOpen') {
    docs.set(params.textDocument.uri, params.textDocument.text)
    publish(params.textDocument.uri)
  } else if (method === 'textDocument/didChange') {
    docs.set(params.textDocument.uri, params.contentChanges[0].text)
    publish(params.textDocument.uri)
  } else if (method === 'textDocument/completion') {
    send({ id, result: { isIncomplete: false, items: [{ label: 'greet_world', kind: 3, detail: 'def greet_world(name: str)' }, { label: 'greeting', kind: 6, insertText: 'greeting' }] } })
  } else if (method === 'textDocument/hover') {
    const word = wordAt(params.textDocument.uri, params.position)
    send({ id, result: word ? { contents: { kind: 'markdown', value: `**${word}** says hello` } } : null })
  } else if (method === 'textDocument/signatureHelp') {
    const text = (docs.get(params.textDocument.uri) ?? '').split('\n')[params.position.line] ?? ''
    const typed = text.slice(text.lastIndexOf('(', params.position.character - 1) + 1, params.position.character)
    send({
      id,
      result: {
        signatures: [{ label: 'greet_world(name: str, times: int)', parameters: [{ label: 'name: str' }, { label: 'times: int' }] }],
        activeParameter: typed.split(',').length - 1
      }
    })
  } else if (method === 'textDocument/didClose') {
    docs.delete(params.textDocument.uri)
  } else if (method === 'textDocument/definition') {
    const word = wordAt(params.textDocument.uri, params.position)
    if (word === 'print') {
      send({ id, result: { uri: pathToFileURL(LIB).href, range: { start: { line: 0, character: 4 }, end: { line: 0, character: 9 } } } })
      return
    }
    const lines = (docs.get(params.textDocument.uri) ?? '').split('\n')
    const line = lines.findIndex((text) => new RegExp(`^\\s*(def ${word}\\b|${word}\\s*=)`).test(text))
    const character = line < 0 ? 0 : lines[line].indexOf(word)
    send({ id, result: line < 0 ? null : [{ targetUri: params.textDocument.uri, targetRange: { start: { line, character: 0 }, end: { line, character: lines[line].length } }, targetSelectionRange: { start: { line, character }, end: { line, character: character + word.length } } }] })
  } else if (method === 'textDocument/references') {
    const uri = params.textDocument.uri
    const word = wordAt(uri, params.position)
    send({ id, result: word ? occurrences(docs.get(uri), word).map((range) => ({ uri, range })) : [] })
  } else if (method === 'textDocument/rename') {
    const word = wordAt(params.textDocument.uri, params.position)
    const changes = {}
    for (const [uri, text] of everyText()) {
      const edits = occurrences(text, word).map((range) => ({ range, newText: params.newName }))
      if (edits.length) changes[uri] = edits
    }
    send({ id, result: { changes } })
  } else if (method === 'textDocument/codeAction') {
    const uri = params.textDocument.uri
    const line = params.range.start.line
    const text = (docs.get(uri) ?? '').split('\n')[line] ?? ''
    if (!text.includes('undefined_name')) {
      send({ id, result: [] })
      return
    }
    const at = text.indexOf('undefined_name')
    send({
      id,
      result: [
        { title: 'Say hello first', command: { title: 'Say hello first', command: 'fake.greet', arguments: [uri, line] } },
        { title: 'Use None instead', kind: 'quickfix', data: { uri, line, at } },
        { title: 'Define undefined_name', kind: 'quickfix', isPreferred: true, edit: { changes: { [uri]: [{ range: { start: { line, character: 0 }, end: { line, character: 0 } }, newText: 'undefined_name = None\n' }] } } }
      ]
    })
  } else if (method === 'codeAction/resolve') {
    const { uri, line, at } = params.data
    send({ id, result: { ...params, edit: { changes: { [uri]: [{ range: { start: { line, character: at }, end: { line, character: at + 14 } }, newText: 'None' }] } } } })
  } else if (method === 'workspace/executeCommand') {
    const [uri, line] = params.arguments
    ask('workspace/applyEdit', { edit: { changes: { [uri]: [{ range: { start: { line, character: 0 }, end: { line, character: 0 } }, newText: 'print("hello")\n' }] } } }, () => send({ id, result: null }))
  } else if (method === 'textDocument/formatting') {
    const text = docs.get(params.textDocument.uri) ?? ''
    const lines = text.split('\n').length
    send({ id, result: [{ range: { start: { line: 0, character: 0 }, end: { line: lines, character: 0 } }, newText: tidy(text) }] })
  } else if (method === 'shutdown') {
    send({ id, result: null })
  } else if (method === 'exit') {
    process.exit(0)
  } else if (id !== undefined && method) {
    send({ id, result: null })
  }
}

process.stdin.on('data', (chunk) => {
  buffer = Buffer.concat([buffer, chunk])
  for (;;) {
    const end = buffer.indexOf('\r\n\r\n')
    if (end < 0) return
    const length = Number(/Content-Length: (\d+)/i.exec(buffer.slice(0, end).toString())[1])
    if (buffer.length < end + 4 + length) return
    const body = buffer.slice(end + 4, end + 4 + length).toString()
    buffer = buffer.slice(end + 4 + length)
    handle(JSON.parse(body))
  }
})
