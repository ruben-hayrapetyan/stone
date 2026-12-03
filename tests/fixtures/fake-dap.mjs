#!/usr/bin/env node
/**
 * A debug adapter for tests. It speaks DAP over stdio in debugpy's order (the
 * `initialized` event only once `launch` has come, and the reply to `launch`
 * only after `configurationDone`), logs every message it receives to the file
 * named first on its command line, and "runs" the program a line at a time:
 * `name = expression` assigns, `print(expression)` prints, and a line that is
 * `crash()` ends the program with an error.
 */
import fs from 'node:fs'

const log = process.argv[2]
let buffer = Buffer.alloc(0)
let seq = 1
let lines = []
let pc = 0
let breakpoints = new Set()
const vars = {}
let launchSeq = null

function send(message) {
  const body = Buffer.from(JSON.stringify({ seq: seq++, ...message }))
  process.stdout.write(Buffer.concat([Buffer.from(`Content-Length: ${body.length}\r\n\r\n`), body]))
}
const reply = (request, body = {}) => send({ type: 'response', request_seq: request.seq, command: request.command, success: true, body })
const event = (name, body = {}) => send({ type: 'event', event: name, body })

function evaluate(expression) {
  return new Function(...Object.keys(vars), `return (${expression})`)(...Object.values(vars))
}

function finish(exitCode) {
  event('exited', { exitCode })
  event('terminated')
}

/** Runs the line at pc; false once the program is over. */
function step() {
  if (pc >= lines.length) return false
  const line = lines[pc].trim()
  const assign = /^(\w+)\s*=\s*(.+)$/.exec(line)
  const print = /^print\((.*)\)$/.exec(line)
  if (assign) vars[assign[1]] = evaluate(assign[2])
  else if (print) event('output', { category: 'stdout', output: `${evaluate(print[1])}\n` })
  else if (line === 'crash()') {
    event('output', { category: 'stderr', output: 'RuntimeError: crashed\n' })
    finish(1)
    return false
  }
  pc++
  return true
}

function stopOrFinish(reason) {
  if (pc >= lines.length) finish(0)
  else event('stopped', { reason, threadId: 1 })
}

function runOn() {
  do {
    if (!step()) return
  } while (pc < lines.length && !breakpoints.has(pc + 1))
  stopOrFinish('breakpoint')
}

function handle(message) {
  if (log) fs.appendFileSync(log, JSON.stringify(message) + '\n')
  if (message.type !== 'request') return
  const { command, arguments: args } = message
  if (command === 'initialize') reply(message, { supportsConfigurationDoneRequest: true })
  else if (command === 'launch') {
    lines = fs.readFileSync(args.program, 'utf8').split('\n')
    if (lines.at(-1) === '') lines.pop()
    launchSeq = message
    // As debugpy can: ask the client for a terminal, which Stone should decline.
    send({ type: 'request', command: 'runInTerminal', arguments: { args: ['python3'] } })
    event('initialized')
  } else if (command === 'setBreakpoints') {
    breakpoints = new Set(args.breakpoints.map((b) => b.line))
    reply(message, { breakpoints: args.breakpoints.map((b) => ({ verified: true, line: b.line })) })
  } else if (command === 'configurationDone') {
    reply(message)
    reply(launchSeq)
    if (breakpoints.has(1)) stopOrFinish('breakpoint')
    else runOn()
  } else if (command === 'threads') reply(message, { threads: [{ id: 1, name: 'MainThread' }] })
  else if (command === 'stackTrace') {
    reply(message, { stackFrames: [{ id: 1, name: '<module>', line: pc + 1, column: 1, source: { path: launchSeq.arguments.program } }] })
  } else if (command === 'scopes') reply(message, { scopes: [{ name: 'Locals', variablesReference: 1, expensive: false }] })
  else if (command === 'variables') {
    const own = Object.entries(vars).map(([name, value]) => ({ name, value: JSON.stringify(value), type: typeof value, variablesReference: 0 }))
    reply(message, { variables: [{ name: 'special variables', value: '', variablesReference: 2 }, { name: '__name__', value: "'__main__'", variablesReference: 0 }, ...own] })
  } else if (command === 'continue') {
    reply(message, { allThreadsContinued: true })
    runOn()
  } else if (command === 'next' || command === 'stepIn' || command === 'stepOut') {
    reply(message)
    if (step()) stopOrFinish('step')
  } else if (command === 'disconnect') {
    reply(message)
    process.exit(0)
  } else reply(message)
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
