import { spawn, type ChildProcess } from 'node:child_process'
import { notFoundHint } from '@shared/not-found'
import { remoteScript, sshArgs } from '@shared/remote-run'
import { mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { commandFor, languageFor } from '@shared/code-langs'
import type { CodeRunResult } from '@shared/types'
import { displayParser, type DisplayItem, type Piece } from '@shared/display-protocol'
import { displayEnv, pythonRunnerFor } from './python-display'
import { lineHelpers } from './line-helpers'
import { lineByLineEnv } from '@shared/line-by-line'
import { HELD_BACK, OutputCap, skippedLine } from '@shared/output-cap'
import { withoutScratchFolder } from '@shared/scratch-folder'

/**
 * Running a fenced code block.
 *
 * The block is written to a scratch file and its language's command line is
 * handed to the user's login shell, which is the only arrangement that finds
 * the interpreters a developer actually has: an app launched from the Finder
 * or the Start menu inherits a PATH with no nvm, no pyenv and no homebrew in
 * it. The shell reads their profile, so `python3` here means the `python3`
 * their terminal means.
 *
 * Nothing runs on its own. Every run starts at a button in the note, and the
 * first one asks first — a note can arrive from the web clipper, and a code
 * block in it is a program someone else wrote.
 */

/**
 * Colour codes, which would otherwise print as gibberish in a pane that is a
 * `<pre>` rather than a terminal. Built from the code point: an escape
 * character written literally into the source is invisible to anyone reading
 * this line.
 */
const ANSI_RE = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[ -/]*[@-~]`, 'g')

interface Job {
  child: ChildProcess
  cancelled: boolean
  /** Whether what the user types can still reach the program. */
  takesInput: boolean
  /** A line typed is a person answering, so the time limit starts over. */
  restartTimer: () => void
  /** Shows a line typed among the output, before the program's answer to it (decision 580). */
  echo: (text: string) => void
}

const running = new Map<string, Job>()

export interface RunCodeRequest {
  /** The renderer's id for this run, so a stop button has something to name. */
  id: string
  /** The fence's info string, as written. */
  lang: string
  code: string
  /** Where the command runs — the note's folder, so relative paths work. */
  cwd: string | null
  timeoutMs: number
  /** The user's language table from Settings, keyed by language id. */
  overrides: Record<string, string>
  /** A machine to run the block on over SSH, or none for this one. */
  host?: string | null
  /**
   * Why this block ran on its own rather than in the note's session, when the
   * note is a notebook and something about the block ruled it out.
   */
  note?: string | null
  /** `in` is a line the user typed (decision 580). */
  onChunk: (stream: 'out' | 'err' | 'in', text: string) => void
  /** A picture or table the block sent (`@shared/display-protocol`). */
  onDisplay?: (item: DisplayItem) => void
}

/**
 * Hands each piece of a block's output on: text as text, a picture or table
 * to `onDisplay`, and a word about one that could not be shown as an error.
 */
export function deliverPieces(
  pieces: Piece[],
  onText: (stream: 'out' | 'err', text: string) => void,
  onDisplay: ((item: DisplayItem) => void) | undefined
): void {
  for (const piece of pieces) {
    if ('text' in piece) onText('out', piece.text)
    else if ('display' in piece) onDisplay?.(piece.display)
    else onText('err', `[${piece.dropped}]\n`)
  }
}

/** Quote a path for the shell that will run the line. */
export function quote(value: string): string {
  if (process.platform === 'win32') return `"${value.replace(/"/g, '""')}"`
  return `'${value.replace(/'/g, `'\\''`)}'`
}

function fill(template: string, file: string, dir: string, name: string): string {
  return template
    .replace(/\{file\}/g, quote(file))
    .replace(/\{dir\}/g, quote(dir))
    .replace(/\{name\}/g, quote(name))
}

/**
 * Kill the whole process group.
 *
 * The child is the shell, not the interpreter, so killing the child alone
 * leaves the program running with nothing left to read its output. That group
 * is why the shell is spawned detached.
 */
export function killTree(child: ChildProcess, signal: NodeJS.Signals): void {
  if (!child.pid) return
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    process.kill(-child.pid, signal)
  } catch {
    // The group is already gone, or was never made; the child may not be.
    child.kill(signal)
  }
}

/** Sends a line the user typed to a running block, or ends its input on null. Returns whether it went anywhere. */
export function sendRunInput(id: string, text: string | null): boolean {
  const job = running.get(id)
  if (!job || !job.takesInput || !job.child.stdin || job.child.stdin.writableEnded) return false
  if (text === null) {
    job.takesInput = false
    job.child.stdin.end()
  } else {
    if (text) job.echo(text)
    job.child.stdin.write(text)
    job.restartTimer()
  }
  return true
}

export function cancelRun(id: string): boolean {
  const job = running.get(id)
  if (!job) return false
  job.cancelled = true
  killTree(job.child, 'SIGTERM')
  // A program that traps SIGTERM, or one wedged in a syscall, gets a moment to
  // exit on its own terms before the stop button is made to mean it.
  setTimeout(() => {
    if (running.get(id) === job) killTree(job.child, 'SIGKILL')
  }, 2000)
  return true
}

/** Stop everything still running — the window is going away. */
export function cancelAllRuns(): void {
  for (const id of [...running.keys()]) cancelRun(id)
}

export async function runCode(request: RunCodeRequest): Promise<CodeRunResult> {
  const language = languageFor(request.lang, request.overrides)
  if (!language) {
    throw new Error(
      `Stone has no runner for ${request.lang.trim() || 'plain'} blocks. Add a command for it in Settings, under Code.`
    )
  }

  // Most languages need nothing said about the block beyond writing it down.
  // Java does — what the file is called is part of its program, and what runs
  // it depends on whether the block is a program at all. A host is taken to
  // be Linux or a Mac: Stone can only reach one over a POSIX shell.
  const host = request.host?.trim() || null
  const platform = host ? 'linux' : process.platform
  const plan = language.plan?.(request.code, platform)
  const command = commandFor(language, request.overrides, platform, plan)
  const name = plan?.name ?? 'main'
  const text = plan?.text ?? request.code

  let dir: string | null = null
  /** The scratch folder as the block's programs may name it, taken out of what they print (decision 687). */
  let scratch: string[] = []
  let program: string
  let args: string[]
  if (host) {
    program = 'ssh'
    args = sshArgs(host, remoteScript(command, language.ext, name))
  } else {
    dir = await mkdtemp(path.join(os.tmpdir(), 'stone-run-'))
    scratch = [dir, await realpath(dir)]
    const file = path.join(dir, `${name}.${language.ext}`)
    await writeFile(file, text, 'utf8')
    const runs = language.id === 'python' ? await pythonRunnerFor(file) : file
    const line = fill(command, runs, dir, name)
    program = process.platform === 'win32' ? (process.env.COMSPEC ?? 'cmd.exe') : (process.env.SHELL ?? '/bin/sh')
    args = process.platform === 'win32' ? ['/d', '/s', '/c', line] : ['-lc', line]
  }
  const started = Date.now()
  // Over SSH the helpers are not on the other machine, so Python there draws nothing.
  const pictures = host ? {} : await displayEnv(process.env)
  const lineByLine = host ? {} : lineByLineEnv(language.id, await lineHelpers(), process.env, path.delimiter)

  try {
    return await new Promise<CodeRunResult>((resolve, reject) => {
      const child = spawn(program, args, {
        cwd: request.cwd ?? os.homedir(),
        stdio: ['pipe', 'pipe', 'pipe'],
        // Its own process group, so stop reaches the interpreter and not just
        // the shell that launched it.
        detached: process.platform !== 'win32',
        env: {
          ...process.env,
          // Line buffering off, or a Python script's prints all arrive at once
          // when it exits and the block looks frozen while it works.
          PYTHONUNBUFFERED: '1',
          FORCE_COLOR: '0',
          NO_COLOR: '1',
          TERM: 'dumb',
          ...pictures,
          ...lineByLine
        }
      })

      const echo = (text: string): void => request.onChunk('in', text)
      const job: Job = { child, cancelled: false, takesInput: !host, restartTimer: () => {}, echo }
      running.set(request.id, job)

      const cap = new OutputCap()
      let timedOut = false
      let settled = false

      const sendText = (stream: 'out' | 'err', raw: string): void => {
        if (!raw) return
        const { now, passed } = cap.take(stream, withoutScratchFolder(raw.replace(ANSI_RE, ''), scratch, path.sep))
        if (now) request.onChunk(stream, now)
        if (passed) request.onChunk('err', HELD_BACK)
      }
      // Pictures come on standard output only, and do not count towards the text limit.
      const pictureStream = displayParser()
      const emit = (stream: 'out' | 'err', chunk: Buffer): void => {
        if (stream === 'err') sendText('err', chunk.toString())
        else deliverPieces(pictureStream.push(chunk.toString()), sendText, request.onDisplay)
      }

      child.stdout.on('data', (chunk: Buffer) => emit('out', chunk))
      child.stderr.on('data', (chunk: Buffer) => emit('err', chunk))

      const finish = (fn: () => void): void => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        running.delete(request.id)
        fn()
      }

      const expire = (): void => {
        timedOut = true
        killTree(child, 'SIGKILL')
      }
      let timer = setTimeout(expire, request.timeoutMs)
      job.restartTimer = () => {
        clearTimeout(timer)
        timer = setTimeout(expire, request.timeoutMs)
      }

      child.on('error', (err) =>
        finish(() => reject(new Error(`${program} could not be started: ${err.message}`)))
      )

      child.on('close', (code, signal) => {
        deliverPieces(pictureStream.end(), sendText, request.onDisplay)
        const { skipped, tail } = cap.finish()
        if (skipped > 0) request.onChunk('err', skippedLine(skipped))
        for (const piece of tail) request.onChunk(piece.stream, piece.text)
        finish(() =>
          resolve({
            code: code ?? null,
            signal: signal ?? null,
            timedOut,
            cancelled: job.cancelled && !timedOut,
            ms: Date.now() - started,
            session: false,
            count: null,
            note: [request.note, notFoundHint(code, command, language.label)].filter(Boolean).join(' ') || null
          })
        )
      })

      // Standard input stays open for what the user types under the block, so
      // input() works; a program that reads to the end waits for the user to
      // end input or stop it. Over SSH the code itself is what goes in, and the
      // host's scratch file is made from it, so there is no input to give.
      child.stdin.on('error', () => undefined)
      if (host) child.stdin.end(text)
    })
  } finally {
    if (dir) await rm(dir, { recursive: true, force: true }).catch(() => {})
  }
}
