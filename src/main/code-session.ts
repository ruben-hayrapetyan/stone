import { notFoundHint } from '@shared/not-found'
import { movePath, type Move } from '@shared/path-move'
import { parseVariables, variablesProbe, type SessionVariable } from '@shared/variables'
import { scanner, type Scanner } from '@shared/session-scanner'
import { placeBlock, placeFrames, type SnippetPlaces } from '@shared/jshell-places'
import { spawn, type ChildProcess } from 'node:child_process'
import { rmSync } from 'node:fs'
import type { Socket } from 'node:net'
import { mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { commandFor, languageFor, type CodeLanguage } from '@shared/code-langs'
import { kernelFor, type CodeKernel } from '@shared/code-kernels'
import type { CodeRunResult, CodeSessionInfo } from '@shared/types'
import { deliverPieces, killTree, quote } from './run-code'
import { displayEnv } from './python-display'
import { openBlockInput } from './session-input'
import { displayParser, type DisplayItem } from '@shared/display-protocol'
import { HELD_BACK, OutputCap, skippedLine } from '@shared/output-cap'

/**
 * One running process per note per language, so a note's blocks can go on from
 * one another.
 *
 * The session is the whole feature: a block does not re-run what came before it
 * because what came before it is still there, in a jshell or a Python that has
 * been sitting open since the first block was run. What this file adds around
 * that is the bookkeeping such a thing needs — one block at a time and in the
 * order they were asked for, a marker protocol that says where one block's
 * output stops and the next begins, and an end for every way a session can
 * reach one: the user restarting it, a block that will not finish, the process
 * dying on its own, half an hour of nobody touching it, and the window closing.
 *
 * Nothing here starts a session on its own. The first block the user runs in a
 * note starts it, and it has already been through the same consent the one-shot
 * runner asks for.
 */

/** Long enough that a JVM has started and said hello. */
const HANDSHAKE_MS = 30_000

/** A session nobody has run a block in for this long is not being used. */
const IDLE_MS = 30 * 60 * 1000

const ANSI_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[ -/]*[@-~]`, 'g')

export interface SessionRunRequest {
  id: string
  lang: string
  code: string
  /** Which note's session this is; blocks in different notes never share one. */
  notePath: string
  cwd: string | null
  timeoutMs: number
  overrides: Record<string, string>
  /** `in` is a line the user typed, sent among the output so it shows where it went in (decision 580). */
  onChunk: (stream: 'out' | 'err' | 'in', text: string) => void
  onPhase: (phase: SessionPhase) => void
  /** A picture or table the block sent (`@shared/display-protocol`). */
  onDisplay?: (item: DisplayItem) => void
}

interface Cell {
  id: string
  /** A look into the session rather than a block: not counted, and not announced. */
  quiet?: boolean
  code: string
  note: string | null
  timeoutMs: number
  /** `in` is a line the user typed, sent among the output so it shows where it went in (decision 580). */
  onChunk: (stream: 'out' | 'err' | 'in', text: string) => void
  onPhase: (phase: SessionPhase) => void
  onDisplay?: (item: DisplayItem) => void
  /** Pictures and tables picked out of the block's standard output. */
  pictures: ReturnType<typeof displayParser>
  /** Set while the block is waiting for a line the user types. */
  waiting: boolean
  /** Whether what the block shows stops partway along a line, as a prompt does (decision 592). */
  lineOpen: boolean
  /** A shell block's way in for what the user types, and whether the block has its end open (decision 516). */
  input: Socket | null
  listening: boolean
  settle: (result: CodeRunResult) => void
  /** The stream readers that pick this block's output out of the session's. */
  scan: { out: Scanner; err: Scanner }
  /** Set when the marker for that stream has come back. */
  sawOut: boolean
  sawErr: boolean
  status: string | null
  text: string
  /** Output past the limit, held back to show its end when the block ends, as the one-shot runner does. */
  cap: OutputCap
  started: number
  cancelled: boolean
  timedOut: boolean
  timer: NodeJS.Timeout | null
}

interface Session {
  key: string
  notePath: string
  langId: string
  label: string
  kernel: CodeKernel
  child: ChildProcess
  dir: string
  nonce: string
  /** Blocks run in it so far — the `[3]` beside the block. */
  count: number
  queue: Cell[]
  current: Cell | null
  /** The block that ran last, which output printed after it finished goes to (decision 152). */
  last: Cell | null
  /** Resolves when the prologue has been swallowed and the session will answer. */
  ready: Promise<void>
  dead: boolean
  idle: NodeJS.Timeout | null
  /** The named pipe a shell block reads what is typed from, for a driver that reads one (decision 516). */
  inputPath: string | null
  /** Which block and line each of jshell's snippets is, for naming an error's frames (decision 649). */
  places: SnippetPlaces
}

/**
 * Where a block is: waiting its turn, waiting for its session, running, waiting for a line of input, or a shell block
 * reading what is typed for as long as it runs.
 */
export type SessionPhase = 'queued' | 'starting' | 'running' | 'input' | 'reading'

const sessions = new Map<string, Session>()

/**
 * Sessions that are still starting.
 *
 * Starting one is asynchronous — a directory to make, a driver to write, a JVM
 * to wait for — and "Run all blocks" asks for several at once. Without somewhere
 * to put the half-started session, each of those blocks looks, finds nothing,
 * and starts a session of its own: the note ends up with three jshells, none of
 * which has seen the others' blocks, which is the exact failure this whole file
 * exists to prevent.
 */
const starting = new Map<string, Promise<Session>>()

/** Told whenever a session appears, advances or goes away. */
let onChange: (() => void) | null = null

export function watchSessions(fn: () => void): void {
  onChange = fn
}

function changed(): void {
  onChange?.()
}

export function listSessions(): CodeSessionInfo[] {
  return [...sessions.values()]
    .filter((session) => !session.dead)
    .map((session) => ({
      notePath: session.notePath,
      langId: session.langId,
      label: session.label,
      count: session.count
    }))
}

function keyOf(notePath: string, langId: string): string {
  return `${notePath}\u0000${langId}`
}

// ------------------------------------------------------------------ feasible

/**
 * Whether a block can join a session, and why not when it cannot.
 *
 * A `no` is not a failure: the caller runs the block on its own instead, which
 * is what Stone did for every block before sessions existed. The reason is
 * carried through to the block's status line so that the difference is visible
 * rather than mysterious — a Java block that quietly stopped sharing state with
 * the rest of the note would be a bug the user could not see.
 */
export function sessionPlan(
  lang: string,
  code: string,
  overrides: Record<string, string>
): { kernel: CodeKernel; language: CodeLanguage; note: string | null } | { reason: string } {
  const language = languageFor(lang, overrides)
  if (!language) return { reason: '' }

  const kernel = kernelFor(language.id)
  if (!kernel) {
    return { reason: `Stone has no session for ${language.label}, so this block ran on its own.` }
  }

  // A custom command is the user saying how this language is run, and a session
  // Stone starts its own way would ignore them. Driver kernels do use it — the
  // driver is just a file for that interpreter to run — so this only bites the
  // languages whose session is a program of its own, such as Java's jshell.
  if (kernel.repl && overrides[language.id]?.trim()) {
    return {
      reason: `${language.label} has a custom command in Settings, so this block ran on its own rather than in a session Stone started its own way.`
    }
  }

  const rejected = kernel.reject?.(code)
  if (rejected) return { reason: rejected }

  return { kernel, language, note: null }
}

// -------------------------------------------------------------------- output

/** Output printed after its block finished: no marker can come in it, so it needs no scanning. */
function deliverLate(session: Session, cell: Cell, stream: 'out' | 'err', text: string): void {
  if (stream === 'err') return deliver(session, cell, 'err', text)
  deliverPieces(cell.pictures.push(text), (to, piece) => deliver(session, cell, to, piece), cell.onDisplay)
}

/** Hands a run of output to the block, as much of it as shows now. */
function deliver(session: Session, cell: Cell, stream: 'out' | 'err', text: string): void {
  const placed = session.kernel.placesSnippets ? placeFrames(text, session.places) : text
  const { now, passed } = cell.cap.take(stream, placed)
  if (now) show(session, cell, stream, now)
  if (passed) cell.onChunk('err', HELD_BACK)
}

/** The end of what the block printed past the limit, once it has ended. */
function showTail(session: Session, cell: Cell): void {
  const { skipped, tail } = cell.cap.finish()
  if (skipped > 0) cell.onChunk('err', skippedLine(skipped))
  for (const piece of tail) show(session, cell, piece.stream, piece.text)
}

/** Shows output in the block, split by stream where the kernel says so. */
function show(session: Session, cell: Cell, stream: 'out' | 'err', text: string): void {
  cell.text += text
  if (text) cell.lineOpen = !text.endsWith('\n')

  const classify = session.kernel.classify
  if (!classify) cell.onChunk(stream, text)
  else {
    // Group consecutive lines that land on the same stream, so the note gets
    // one span per run of output rather than one per line.
    let run = ''
    let on: 'out' | 'err' | null = null
    for (const line of text.split(/(?<=\n)/)) {
      const where = classify(line)
      if (on !== null && where !== on) {
        cell.onChunk(on, run)
        run = ''
      }
      on = where
      run += line
    }
    if (on !== null && run) cell.onChunk(on, run)
  }
}

// ------------------------------------------------------------------- session

async function start(
  notePath: string,
  kernel: CodeKernel,
  language: CodeLanguage,
  overrides: Record<string, string>,
  cwd: string | null
): Promise<Session> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'stone-session-'))
  const nonce = `__STONE_${Math.random().toString(36).slice(2, 10)}__`

  // A pipe made by a Windows bash is one Node cannot write to, so there the block reads nothing, as it did before.
  const inputPath = kernel.pipesInput && process.platform !== 'win32' ? path.join(dir, 'input') : null
  let line: string
  if (kernel.driver) {
    const file = path.join(dir, kernel.driver.name)
    await writeFile(file, kernel.driver.source, 'utf8')
    // The language's own command line, pointed at the driver instead of a
    // block, so a custom interpreter in Settings runs the session too.
    const base = commandFor(language, overrides, process.platform)
    line = `${base
      .replace(/\{file\}/g, quote(file))
      .replace(/\{dir\}/g, quote(dir))
      .replace(/\{name\}/g, quote(path.parse(kernel.driver.name).name))} ${quote(nonce)}`
    if (inputPath) line += ` ${quote(inputPath)}`
  } else {
    const repl =
      process.platform === 'win32' && kernel.replWindows ? kernel.replWindows : kernel.repl
    line = (repl ?? '').replace(/\{dir\}/g, quote(dir)).replace(/\{nonce\}/g, quote(nonce))
  }

  const shell =
    process.platform === 'win32'
      ? (process.env.COMSPEC ?? 'cmd.exe')
      : (process.env.SHELL ?? '/bin/sh')
  const args = process.platform === 'win32' ? ['/d', '/s', '/c', line] : ['-lc', line]

  const child = spawn(shell, args, {
    cwd: cwd ?? os.homedir(),
    stdio: ['pipe', 'pipe', 'pipe'],
    detached: process.platform !== 'win32',
    env: {
      ...process.env,
      PYTHONUNBUFFERED: '1',
      FORCE_COLOR: '0',
      NO_COLOR: '1',
      TERM: 'dumb',
      ...(await displayEnv(process.env))
    }
  })

  const session: Session = {
    key: keyOf(notePath, language.id),
    notePath,
    langId: language.id,
    label: language.label,
    kernel,
    child,
    dir,
    nonce,
    count: 0,
    queue: [],
    current: null,
    last: null,
    places: new Map(),
    ready: Promise.resolve(),
    dead: false,
    idle: null,
    inputPath
  }

  // The handshake: everything the session says for itself — a JVM's banner, the
  // feedback settings being accepted — is printed before the first marker and
  // belongs to no block, so it is read and dropped.
  session.ready = new Promise<void>((resolve, reject) => {
    let out = false
    let err = false
    const settle = (): void => {
      if (out && err) {
        clearTimeout(timer)
        resolve()
      }
    }
    const timer = setTimeout(() => {
      reject(new Error(`The ${language.label} session did not start within 30 seconds.`))
      end(session, false)
    }, HANDSHAKE_MS)

    const outScan = scanner(
      nonce,
      () => {},
      () => {
        out = true
        settle()
      }
    )
    const errScan = scanner(
      nonce,
      () => {},
      () => {
        err = true
        settle()
      }
    )

    const route =
      (stream: 'out' | 'err') =>
      (chunk: Buffer): void => {
        const text = chunk.toString().replace(ANSI_RE, '')
        const cell = session.current
        // Once a block is in, the scanners are its own.
        if (cell) cell.scan[stream](text)
        // A timer or a background job the last block started can print after it has finished.
        else if (session.last) deliverLate(session, session.last, stream, text)
        else if (stream === 'out') outScan(text)
        else errScan(text)
      }

    child.stdout.on('data', route('out'))
    child.stderr.on('data', route('err'))
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(new Error(`The ${language.label} session could not be started: ${error.message}`))
      end(session, false)
    })
    child.on('close', (code, signal) => {
      clearTimeout(timer)
      const missing = kernel.driver ? notFoundHint(code, commandFor(language, overrides, process.platform), language.label) : null
      reject(new Error(missing ? `The ${language.label} session could not start. ${missing}` : `The ${language.label} session ended before it could be used.`))
      end(session, false, { code, signal })
    })

    // A program that has already exited makes these writes fail, and a failure nothing hears is thrown out of the
    // main process (decision 451); its close says why the session ended.
    child.stdin.on('error', () => undefined)
    child.stdin.write(kernel.prologue?.(nonce) ?? '')
    child.stdin.write(kernel.wire('', nonce, 'start'))
  })

  sessions.set(session.key, session)
  changed()
  return session
}

/**
 * Ends a session and tells whatever was waiting on it. The block running when the session's process exits on its
 * own gets the code it exited with, as a block run on its own would (decision 155); the blocks queued are not run.
 */
function end(session: Session, restarted: boolean, exit: { code: number | null; signal: NodeJS.Signals | null } | null = null): void {
  if (session.dead) return
  session.dead = true
  if (session.idle) clearTimeout(session.idle)
  sessions.delete(session.key)

  const running = session.current
  const waiting = [running, ...session.queue].filter((cell): cell is Cell => cell !== null)
  session.current = null
  session.queue = []

  for (const cell of waiting) {
    if (cell.timer) clearTimeout(cell.timer)
    closeInput(cell)
    // Only an exit of the session's own carries a code; ended by Stone, the block was stopped.
    const ran = cell === running && exit !== null
    if (cell === running) showTail(session, cell)
    cell.settle({
      code: ran ? exit.code : null,
      signal: ran ? exit.signal : null,
      timedOut: cell.timedOut,
      cancelled: cell.cancelled || !ran,
      ms: Date.now() - cell.started,
      session: true,
      count: null,
      note: restarted
        ? `The ${session.label} session was restarted, so what the note's earlier blocks declared is gone.`
        : `The ${session.label} session ended.`
    })
  }

  killTree(session.child, 'SIGKILL')
  // Synchronous, because the app closing is one of the ways a session ends and
  // an awaited unlink does not finish once the process is on its way out. The
  // directory holds one small driver file, so this costs nothing.
  try {
    rmSync(session.dir, { recursive: true, force: true })
  } catch {
    // Already gone, or held open on Windows; the OS reclaims its own temp.
  }
  changed()
}

/**
 * A note renamed or moved, alone or with its folder, takes its sessions with it, as its tabs and its blocks'
 * output go with it; the session left under the old path ran on unseen (decision 169).
 */
export function moveSessions(move: Move): void {
  const moved = movePath(move)
  let any = false
  for (const session of [...sessions.values()]) {
    const notePath = moved(session.notePath)
    if (notePath === session.notePath) continue
    sessions.delete(session.key)
    session.notePath = notePath
    session.key = keyOf(notePath, session.langId)
    sessions.set(session.key, session)
    any = true
  }
  if (any) changed()
}

/** Restarts a note's session — the "run everything again from a clean slate" escape hatch. */
export function restartSession(notePath: string, langId: string | null): boolean {
  let found = false
  for (const session of [...sessions.values()]) {
    if (session.notePath !== notePath) continue
    if (langId && session.langId !== langId) continue
    end(session, true)
    found = true
  }
  return found
}

/** Everything goes: the window is closing. */
export function endAllSessions(): void {
  for (const session of [...sessions.values()]) end(session, false)
}

// ---------------------------------------------------------------------- cells

function touch(session: Session): void {
  if (session.idle) clearTimeout(session.idle)
  session.idle = setTimeout(() => end(session, false), IDLE_MS)
  // The sweep should not be what keeps the app awake.
  session.idle.unref?.()
}

/** A block's readers before it starts, which nothing reaches. */
function notScanned(): Cell['scan'] {
  const nothing = (): Scanner => Object.assign(() => {}, { settle: () => {} })
  return { out: nothing(), err: nothing() }
}

function startTimer(session: Session, cell: Cell): void {
  if (cell.timer) clearTimeout(cell.timer)
  cell.timer = setTimeout(() => {
    cell.timedOut = true
    stopCell(session, cell)
  }, cell.timeoutMs)
}

/**
 * Answers a block waiting in `input()` with a line the user typed, or with the
 * end of input on null. Returns whether a block was waiting.
 */
export function sendSessionInput(id: string, text: string | null): boolean {
  for (const session of sessions.values()) {
    const cell = session.current
    if (!cell || cell.id !== id) continue
    if (cell.listening) return typeInto(session, cell, text)
    if (!cell.waiting) continue
    cell.waiting = false
    // The line typed is shown after what the block printed before it asked (third audit, files-search 11), and
    // before its answer, as it is sent with the output rather than after the call that carried it (decision 580).
    cell.scan.out.settle()
    if (text) echo(cell, text)
    session.child.stdin?.write(`${JSON.stringify(text)}\n`)
    // A person answering is not the block running away.
    startTimer(session, cell)
    cell.onPhase('running')
    return true
  }
  return false
}

/** Shows what the user typed for a block among its output, where it went in (decision 580). */
function echo(cell: Cell, text: string): void {
  cell.onChunk('in', text)
  cell.lineOpen = !text.endsWith('\n')
}

/** Sends a shell block what was typed, or ends its input on null, so a block reading to the end finishes. */
function typeInto(session: Session, cell: Cell, text: string | null): boolean {
  if (text === null) {
    cell.input?.end()
    cell.input = null
    cell.listening = false
  } else {
    cell.scan.out.settle()
    if (text) echo(cell, text)
    cell.input?.write(text)
    startTimer(session, cell)
  }
  return true
}

/** Lets go of a block's pipe, along with anything typed that it never read. */
function closeInput(cell: Cell): void {
  cell.input?.destroy()
  cell.input = null
  cell.listening = false
}

function pump(session: Session): void {
  if (session.dead || session.current || session.queue.length === 0) return

  const cell = session.queue.shift()!
  session.current = cell
  if (!cell.quiet) session.count += 1
  const count = session.count
  cell.started = Date.now()
  cell.onPhase('running')

  const finish = (): void => {
    if (session.current !== cell) return
    if (cell.timer) clearTimeout(cell.timer)
    closeInput(cell)
    deliverPieces(cell.pictures.end(), (stream, piece) => deliver(session, cell, stream, piece), cell.onDisplay)
    showTail(session, cell)
    session.current = null
    // A look at the session's variables is not a block, and what it prints is its own.
    if (!cell.quiet) session.last = cell

    const failed =
      cell.status !== null ? cell.status !== '0' : (session.kernel.failed?.(cell.text) ?? false)

    cell.settle({
      // The block's own status where the driver gives one, as sys.exit(3) does (decision 166).
      code: failed ? Number(cell.status) || 1 : 0,
      signal: null,
      // An interruptible session answers the interrupt and hands the block back
      // itself, so what the block was stopped *for* is only recorded here.
      timedOut: cell.timedOut,
      cancelled: cell.cancelled && !cell.timedOut,
      ms: Date.now() - cell.started,
      session: true,
      count,
      note: cell.note
    })
    if (!cell.quiet) changed()
    if (!cell.quiet && (cell.cancelled || cell.timedOut)) dropQueue(session, 'was stopped')
    else if (!cell.quiet && failed) dropQueue(session, 'failed')
    pump(session)
  }

  const complete = (stream: 'out' | 'err') => (status: string | null) => {
    if (stream === 'out') {
      cell.sawOut = true
      cell.status = status
    } else cell.sawErr = true
    if (cell.sawOut && cell.sawErr) finish()
  }

  cell.scan = {
    // Each stream's held newline is passed on before the other shows something: the block is still running, so it is
    // the block's own (third audit, files-search 11; decision 685).
    out: scanner(session.nonce, (text) => {
      cell.scan.err.settle()
      deliverPieces(cell.pictures.push(text), (stream, piece) => deliver(session, cell, stream, piece), cell.onDisplay)
    }, complete('out'), () => {
      cell.waiting = true
      // Waiting for a person is not the block running away; the limit starts again with the answer.
      if (cell.timer) clearTimeout(cell.timer)
      cell.timer = null
      cell.onPhase('input')
    }, () => {
      if (!cell.input) return
      cell.listening = true
      cell.onPhase('reading')
    }, session.kernel.placesSnippets ? (id) => {
      if (!cell.quiet) placeBlock(session.places, id + 1, String(count), cell.code)
    } : undefined),
    err: scanner(
      session.nonce,
      (text) => {
        cell.scan.out.settle()
        deliver(session, cell, 'err', text)
      },
      complete('err')
    )
  }

  startTimer(session, cell)

  touch(session)
  // Open before the block is sent, so the block's own open of its pipe does not wait (decision 516).
  if (session.inputPath) cell.input = openBlockInput(session.inputPath)
  // Named by the number its chip will show; the variables probe is not counted (decision 169).
  session.child.stdin?.write(session.kernel.wire(cell.code, session.nonce, cell.quiet ? 'probe' : String(count)))
  if (!cell.quiet) changed()
}

/**
 * A block that failed or was stopped takes the blocks queued after it with it, as Jupyter's Run All stops at a
 * failing cell (decision 153): what they were meant to build on is not there. A look at the variables is kept.
 */
function dropQueue(session: Session, why: 'failed' | 'was stopped'): void {
  const dropped = session.queue.filter((cell) => !cell.quiet)
  session.queue = session.queue.filter((cell) => cell.quiet)
  for (const cell of dropped) {
    cell.settle({
      code: null,
      signal: null,
      timedOut: false,
      cancelled: true,
      ms: 0,
      session: true,
      count: null,
      note: `Not run, since a block before it ${why}.`
    })
  }
}

/**
 * Stops the block that is running.
 *
 * A driver hears the interrupt, prints what it was in the middle of and carries
 * on, so the session and everything the note has declared in it survive. A
 * session that cannot be interrupted — jshell reading from a pipe never sees
 * the signal — has to be ended instead, which is the one case where stopping a
 * block costs the note its state, and is said so in the block's status line.
 */
function stopCell(session: Session, cell: Cell): void {
  if (!session.kernel.interruptible) {
    end(session, true)
    return
  }

  if (session.child.pid) {
    try {
      process.kill(-session.child.pid, 'SIGINT')
    } catch {
      session.child.kill('SIGINT')
    }
  }

  // If the block does not come back from that, the session is wedged and the
  // only thing left is to start it over.
  setTimeout(() => {
    if (session.current === cell) end(session, true)
  }, 2000)
}

/** Stops a block by the id the renderer knows it by. Returns whether one was found. */
export function cancelSessionRun(id: string): boolean {
  for (const session of sessions.values()) {
    if (session.current?.id === id) {
      session.current.cancelled = true
      // A block stopped while it asks starts what it says next on a line of its own, not after the prompt, as
      // `Name? Traceback …` (decision 592).
      if (session.current.waiting && session.current.lineOpen) echo(session.current, '\n')
      stopCell(session, session.current)
      return true
    }
    const queued = session.queue.findIndex((cell) => cell.id === id)
    if (queued !== -1) {
      const [cell] = session.queue.splice(queued, 1)
      cell.settle({
        code: null,
        signal: null,
        timedOut: false,
        cancelled: true,
        ms: 0,
        session: true,
        count: null,
        note: null
      })
      return true
    }
  }
  return false
}

/**
 * Runs a block in its note's session, starting one if this is the first.
 *
 * Blocks queue rather than overlap: one interpreter cannot run two at once, and
 * a note where the user hits Run on three blocks in a row should behave the way
 * a notebook does — each one waits its turn and sees what the one before it did.
 */
export async function runInSession(request: SessionRunRequest): Promise<CodeRunResult> {
  const plan = sessionPlan(request.lang, request.code, request.overrides)
  if ('reason' in plan) throw new Error(plan.reason || 'This block cannot run in a session.')

  const key = keyOf(request.notePath, plan.language.id)
  let session = sessions.get(key)

  if (!session) {
    request.onPhase('starting')
    let pending = starting.get(key)
    if (!pending) {
      pending = start(
        request.notePath,
        plan.kernel,
        plan.language,
        request.overrides,
        request.cwd
      ).finally(() => starting.delete(key))
      starting.set(key, pending)
    }
    session = await pending
  }
  await session.ready
  if (session.dead) throw new Error(`The ${plan.language.label} session ended.`)

  const prepared = plan.kernel.prepare?.(request.code) ?? { code: request.code, note: null }

  return await new Promise<CodeRunResult>((resolve) => {
    const cell: Cell = {
      id: request.id,
      code: prepared.code,
      note: prepared.note,
      timeoutMs: request.timeoutMs,
      onChunk: request.onChunk,
      onPhase: request.onPhase,
      onDisplay: request.onDisplay,
      pictures: displayParser(),
      settle: resolve,
      sawOut: false,
      sawErr: false,
      status: null,
      text: '',
      cap: new OutputCap(),
      started: Date.now(),
      cancelled: false,
      timedOut: false,
      timer: null,
      waiting: false,
      lineOpen: false,
      input: null,
      listening: false,
      scan: notScanned()
    }

    if (session!.current || session!.queue.length > 0) cell.onPhase('queued')
    session!.queue.push(cell)
    pump(session!)
  })
}

/** Long enough for a session to list what it holds; a probe never runs user code. */
const PROBE_TIMEOUT_MS = 10_000

/**
 * The variables a note's session holds, asked of the session itself after
 * whatever is queued in it, or null when there is no session or it cannot say.
 */
export async function inspectSession(notePath: string, langId: string): Promise<SessionVariable[] | null> {
  const probe = variablesProbe(langId)
  const session = sessions.get(keyOf(notePath, langId))
  if (!probe || !session || session.dead) return null
  await session.ready
  return await new Promise<SessionVariable[] | null>((resolve) => {
    const cell: Cell = {
      id: `probe-${session.nonce}-${Date.now()}`,
      quiet: true,
      code: probe,
      note: null,
      timeoutMs: PROBE_TIMEOUT_MS,
      onChunk: () => {},
      onPhase: () => {},
      pictures: displayParser(),
      settle: (result) => resolve(result.timedOut || result.cancelled ? null : parseVariables(langId, cell.text)),
      sawOut: false,
      sawErr: false,
      status: null,
      text: '',
      cap: new OutputCap(),
      started: Date.now(),
      cancelled: false,
      timedOut: false,
      timer: null,
      waiting: false,
      lineOpen: false,
      input: null,
      listening: false,
      scan: notScanned()
    }
    session.queue.push(cell)
    pump(session)
  })
}
