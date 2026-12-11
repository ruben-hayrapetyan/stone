import { existsSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import * as pty from 'node-pty'
import { nearestFolder, shellFor, tabName } from '@shared/terminal-tabs'

/**
 * The shells behind the terminal panel (PROGRESS.md decision 104), each in a
 * pseudo-terminal so programs behave as in any terminal app. Each belongs to
 * the window that opened it and ends with it.
 */

export interface TerminalEvents {
  data: (owner: number, id: string, data: string) => void
  exit: (owner: number, id: string, code: number) => void
}

interface Session {
  owner: number
  name: string
  child: pty.IPty
  pending: string
  timer: ReturnType<typeof setTimeout> | null
  ended: Promise<void>
}

/** Output gathered for this long goes over as one message, rather than one per byte a program writes. */
const BATCH_MS = 4
/** A shell asked to end that has not by now is stopped. */
const END_MS = 1000

export class Terminals {
  private sessions = new Map<string, Session>()
  private next = 1

  constructor(
    private readonly events: TerminalEvents,
    private readonly shell = (): { file: string; args: string[] } => shellFor(process.env, process.platform)
  ) {}

  open(request: { owner: number; cwd: string; cols: number; rows: number }): { id: string; name: string } {
    const { file, args } = this.shell()
    // node-pty starts a terminal for a program that is not there, which ends at once and says nothing (decision 163).
    if (path.isAbsolute(file) && !existsSync(file)) {
      throw new Error(`The shell “${file}” isn’t there, so no terminal could start. Stone starts the shell $SHELL names.`)
    }
    const taken = [...this.sessions.values()].filter((session) => session.owner === request.owner).map((session) => session.name)
    const name = tabName(file, taken)
    const cwd = nearestFolder(request.cwd, existsSync) ?? os.homedir()
    const env: Record<string, string> = {}
    for (const [key, value] of Object.entries(process.env)) if (value !== undefined && !key.startsWith('ELECTRON_')) env[key] = value
    Object.assign(env, { TERM: 'xterm-256color', COLORTERM: 'truecolor', TERM_PROGRAM: 'Stone', PWD: cwd, LANG: process.env.LANG || 'en_US.UTF-8' })

    const child = pty.spawn(file, args, { name: 'xterm-256color', cwd, cols: request.cols, rows: request.rows, env })
    const id = `t${this.next++}`
    let ended = (): void => undefined
    const session: Session = { owner: request.owner, name, child, pending: '', timer: null, ended: new Promise((done) => (ended = done)) }
    this.sessions.set(id, session)
    child.onData((data) => {
      session.pending += data
      session.timer ??= setTimeout(() => this.flush(id, session), BATCH_MS)
    })
    child.onExit(({ exitCode }) => {
      this.flush(id, session)
      this.sessions.delete(id)
      this.events.exit(session.owner, id, exitCode)
      ended()
    })
    return { id, name }
  }

  /** The window a shell belongs to, so a window can only type into its own. */
  ownerOf(id: string): number | null {
    return this.sessions.get(id)?.owner ?? null
  }

  write(id: string, data: string): void {
    this.sessions.get(id)?.child.write(data)
  }

  resize(id: string, cols: number, rows: number): void {
    try {
      this.sessions.get(id)?.child.resize(cols, rows)
    } catch {
      // The shell ended between the panel measuring and this arriving.
    }
  }

  /** Ends a shell as closing a terminal window does, and stops it if it will not go. */
  async close(id: string): Promise<void> {
    const session = this.sessions.get(id)
    if (!session) return
    const signal = (name: string): void => {
      try {
        if (process.platform === 'win32') session.child.kill()
        else session.child.kill(name)
      } catch {
        // Already gone.
      }
    }
    signal('SIGHUP')
    const timer = setTimeout(() => signal('SIGKILL'), END_MS)
    await session.ended
    clearTimeout(timer)
  }

  async closeOwner(owner: number): Promise<void> {
    await Promise.all([...this.sessions].filter(([, session]) => session.owner === owner).map(([id]) => this.close(id)))
  }

  async closeAll(): Promise<void> {
    await Promise.all([...this.sessions.keys()].map((id) => this.close(id)))
  }

  private flush(id: string, session: Session): void {
    if (session.timer) clearTimeout(session.timer)
    session.timer = null
    if (!session.pending) return
    const data = session.pending
    session.pending = ''
    this.events.data(session.owner, id, data)
  }
}
