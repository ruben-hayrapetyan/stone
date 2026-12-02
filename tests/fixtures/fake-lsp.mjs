#!/usr/bin/env node
/**
 * A language server for tests: it speaks LSP over stdio, answers with fixed
 * replies, logs every message it receives to the file named first on its
 * command line, and reports a problem on any line that says `undefined_name`.
 */
import fs from 'node:fs'

const log = process.argv[2]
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
  if (log) fs.appendFileSync(log, JSON.stringify(message) + '\n')
  const { id, method, params } = message
  if (method === 'initialize') {
    send({
      id,
      result: {
        capabilities: {
          textDocumentSync: 1,
          completionProvider: { triggerCharacters: ['.'] },
          hoverProvider: true,
          signatureHelpProvider: { triggerCharacters: ['(', ','] }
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
