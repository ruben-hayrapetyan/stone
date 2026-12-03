import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { CODE_LANGUAGES } from '@shared/code-langs'
import { launchArguments, pausedFrame, variableRows, type VariableRow } from '@shared/debug-lines'
import { FrameReader, encodeFrame } from '@shared/wire-frames'

/**
 * Debugging one code block under a Debug Adapter Protocol adapter, spoken by
 * hand as the language servers are. The block is written to a file of its own,
 * the adapter launches it with the breakpoints set, and every pause is passed
 * on with the line and the names the innermost frame holds.
 */

/** An adapter that has not answered by now is not going to. */
const REQUEST_TIMEOUT_MS = 10_000

export type DebugAction = 'continue' | 'next' | 'stepIn' | 'stepOut'

export type DebugEvent =
  | { kind: 'paused'; fileLine: number | null; frame: string; variables: VariableRow[] }
  | { kind: 'running' }
  | { kind: 'output'; text: string }
  | { kind: 'ended'; error: string | null }

interface Message {
  seq: number
  type: 'request' | 'response' | 'event'
  command?: string
  request_seq?: number
  success?: boolean
  message?: string
  body?: Record<string, unknown>
  event?: string
}

export interface DebugRequest {
  langId: string
  code: string
  /** Lines of the block's file, counted from 1. */
  breakpoints: number[]
  command: string
  cwd: string
  onEvent: (event: DebugEvent) => void
}

export class DebugRun {
  private child: ChildProcess
  private dir: string
  private program: string
  private seq = 1
  private pending = new Map<number, { resolve: (message: Message | null) => void; timer: NodeJS.Timeout }>()
  private threadId = 1
  private ended = false
  private exitCode: number | null = null
  private stderr = ''
  private started = false
  private gone: Promise<void>

  constructor(private request: DebugRequest) {
    const ext = CODE_LANGUAGES.find((language) => language.id === request.langId)?.ext ?? 'txt'
    this.dir = mkdtempSync(path.join(os.tmpdir(), 'stone-debug-'))
    this.program = path.join(this.dir, `block.${ext}`)
    writeFileSync(this.program, request.code)

    // Through the login shell, as blocks run, for the Python and the debugpy the user has set up.
    const shell = process.env.SHELL ?? '/bin/sh'
    this.child = spawn(shell, ['-lc', `exec ${request.command}`], { cwd: request.cwd, stdio: ['pipe', 'pipe', 'pipe'] })
    const reader = new FrameReader()
    this.child.stdout?.on('data', (chunk: Buffer) => {
      for (const message of reader.push(chunk) as Message[]) this.receive(message)
    })
    this.child.stderr?.on('data', (chunk: Buffer) => {
      this.stderr = (this.stderr + chunk.toString()).slice(-2000)
    })
    this.child.stdin?.on('error', () => undefined)
    this.gone = new Promise((resolve) => {
      this.child.on('error', () => resolve())
      this.child.on('exit', () => resolve())
    })
    void this.gone.then(() => this.end(this.started ? null : this.notStarted()))
    void this.begin()
  }

  control(action: DebugAction): void {
    if (this.ended) return
    this.request.onEvent({ kind: 'running' })
    void this.ask(action, { threadId: this.threadId })
  }

  /** Ends the program and the adapter; the adapter is killed if it does not leave within a second. */
  async stop(): Promise<void> {
    if (!this.ended) {
      await Promise.race([this.ask('disconnect', { terminateDebuggee: true }), delay(1000)])
      this.end(null)
    }
    this.child.kill()
    await this.gone
  }

  private async begin(): Promise<void> {
    const ready = await this.ask('initialize', {
      clientID: 'stone',
      clientName: 'Stone',
      adapterID: this.request.langId,
      linesStartAt1: true,
      columnsStartAt1: true,
      pathFormat: 'path',
      supportsRunInTerminalRequest: false
    })
    if (!ready?.success) return
    this.started = true
    // The reply to launch comes only once configuration is done, which waits on
    // the adapter's `initialized` event; see `receive`.
    void this.ask('launch', launchArguments(this.request.langId, this.program, this.request.cwd)).then((reply) => {
      if (reply && !reply.success) this.end(reply.message ?? 'The debugger could not start the block.')
    })
  }

  private async configure(): Promise<void> {
    await this.ask('setBreakpoints', {
      source: { path: this.program },
      breakpoints: this.request.breakpoints.map((line) => ({ line }))
    })
    await this.ask('configurationDone', {})
  }

  private async paused(threadId: number): Promise<void> {
    this.threadId = threadId
    const trace = await this.ask('stackTrace', { threadId, startFrame: 0, levels: 20 })
    const frames = (trace?.body?.stackFrames ?? []) as Parameters<typeof pausedFrame>[0]
    const frame = pausedFrame(frames, this.program)
    if (!frame) return
    const scopes = await this.ask('scopes', { frameId: frame.id })
    const first = ((scopes?.body?.scopes ?? []) as { variablesReference: number }[])[0]
    const variables = first ? await this.ask('variables', { variablesReference: first.variablesReference }) : null
    const rows = variableRows((variables?.body?.variables ?? []) as Parameters<typeof variableRows>[0])
    this.request.onEvent({ kind: 'paused', fileLine: frame.fileLine, frame: frame.name, variables: rows })
  }

  private receive(message: Message): void {
    if (message.type === 'response') {
      const waiting = this.pending.get(message.request_seq ?? -1)
      if (!waiting) return
      this.pending.delete(message.request_seq ?? -1)
      clearTimeout(waiting.timer)
      waiting.resolve(message)
    } else if (message.type === 'event') {
      this.onAdapterEvent(message.event ?? '', message.body ?? {})
    } else if (message.type === 'request') {
      // Asked to open a terminal or start a child session: Stone has neither.
      this.write({ type: 'response', request_seq: message.seq, command: message.command, success: false, message: 'Not supported by Stone.' })
    }
  }

  private onAdapterEvent(name: string, body: Record<string, unknown>): void {
    if (name === 'initialized') void this.configure()
    else if (name === 'stopped') void this.paused(typeof body.threadId === 'number' ? body.threadId : this.threadId)
    else if (name === 'output' && body.category !== 'telemetry' && typeof body.output === 'string') {
      this.request.onEvent({ kind: 'output', text: body.output })
    } else if (name === 'exited' && typeof body.exitCode === 'number') this.exitCode = body.exitCode
    else if (name === 'terminated') {
      this.end(this.exitCode ? `The program stopped with exit code ${this.exitCode}.` : null)
      void this.stop()
    }
  }

  private notStarted(): string {
    const said = this.stderr.trim().split('\n').at(-1)?.trim()
    const name = this.request.command.trim().split(/\s+/).slice(0, 3).join(' ')
    return `The ${this.request.langId} debugger (${name}) did not start${said ? `: ${said}` : ''}. For Python, install debugpy with pip install debugpy; for another language, set its adapter in Settings, under Code.`
  }

  private end(error: string | null): void {
    if (this.ended) return
    this.ended = true
    for (const { resolve, timer } of this.pending.values()) {
      clearTimeout(timer)
      resolve(null)
    }
    this.pending.clear()
    rmSync(this.dir, { recursive: true, force: true })
    this.request.onEvent({ kind: 'ended', error })
  }

  private ask(command: string, args: unknown): Promise<Message | null> {
    if (this.ended) return Promise.resolve(null)
    const seq = this.seq++
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(seq)
        resolve(null)
      }, REQUEST_TIMEOUT_MS)
      this.pending.set(seq, { resolve, timer })
      this.write({ seq, type: 'request', command, arguments: args })
    })
  }

  private write(message: unknown): void {
    if (this.child.exitCode === null && this.child.stdin?.writable) this.child.stdin.write(encodeFrame(message))
  }
}

const delay = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
