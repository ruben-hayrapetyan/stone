import { it } from 'vitest'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { saveEvidence } from './evidence'
import { RUN_ENV, markSession } from './sessions'

const ROOT = path.resolve(__dirname, '../..')
export const CLI = path.join(ROOT, 'scripts/stone-ctl.mjs')

export interface CtlResult {
  code: number
  json: any
  stdout: string
  stderr: string
}

/** A control session of its own, so a test never meets the user's app or another test's. */
export function newSession(): { dir: string; vault: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-ui-'))
  const run = process.env[RUN_ENV]
  if (run) markSession(dir, run)
  const vault = path.join(dir, 'vault')
  writeVault(vault, {
    'Welcome.md': '# Welcome\n\nFirst line.\n',
    'Projects/Website.md': '# Website\n',
    'Archive/Old.md': '# Old\n'
  })
  return { dir, vault }
}

export function writeVault(vault: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const file = path.join(vault, rel)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, content)
  }
}

// The app a wait that gives up was most likely waiting on.
let lastSession: string | null = null

export function ctl(session: string, ...args: string[]): CtlResult {
  lastSession = session
  const run = spawnSync(process.execPath, [CLI, ...args, '--json'], {
    env: { ...process.env, STONE_CTL_DIR: session },
    encoding: 'utf8',
    // Past stone-ctl's own limits (a 60 s launch, a 90 s answer), so its message is what a failure shows.
    timeout: 150_000
  })
  let json: any = null
  try {
    json = JSON.parse(run.stdout)
  } catch {
    // Left null: the test then reports stdout and stderr, which say more than a parse error.
  }
  return { code: run.status ?? -1, json, stdout: run.stdout, stderr: run.stderr }
}

/** Run a command that must succeed, and hand back its result. */
export function ok(session: string, ...args: string[]): any {
  const result = ctl(session, ...args)
  if (result.code !== 0) {
    throw new Error(`stone-ctl ${args.join(' ')} exited ${result.code}\n${result.stdout}\n${result.stderr}`)
  }
  return result.json
}

/**
 * Poll until a value is accepted; fails the test on timeout, so a scenario
 * that waits has also checked. The failure names a folder of evidence from
 * the last app the test spoke to.
 */
export async function until<T>(read: () => T, accept: (value: T) => boolean, timeoutMs = 5000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  let value = read()
  while (!accept(value)) {
    if (Date.now() >= deadline) throw new Error(gaveUp(timeoutMs, value))
    await new Promise((r) => setTimeout(r, 100))
    value = read()
  }
  return value
}

function gaveUp(timeoutMs: number, value: unknown): string {
  const message = `Waited ${timeoutMs} ms; the last value was ${JSON.stringify(value)}`
  const folder = lastSession ? saveEvidence(lastSession) : null
  return folder ? `${message}\nEvidence: ${folder}` : message
}

/** Run a command for its human output, as a person at a terminal sees it. */
export function ctlText(session: string, ...args: string[]): { code: number; stdout: string; stderr: string } {
  const run = spawnSync(process.execPath, [CLI, ...args], {
    env: { ...process.env, STONE_CTL_DIR: session },
    encoding: 'utf8',
    timeout: 90_000
  })
  return { code: run.status ?? -1, stdout: run.stdout, stderr: run.stderr }
}

/**
 * Write notes into the vault and wait until Stone has indexed every one. A
 * refresh straight after writing can run before the file watcher has seen
 * them, and the step after then acts on a note Stone doesn't know yet.
 */
export async function addNotes(session: string, vault: string, files: Record<string, string>): Promise<void> {
  writeVault(vault, files)
  const wanted = Object.keys(files)
  await until(
    () => {
      ok(session, 'call', 'refreshVault')
      return (ok(session, 'state', 'notes').notes as { relPath: string }[]).map((note) => note.relPath)
    },
    (known) => wanted.every((relPath) => known.includes(relPath))
  )
}

export const IS_MAC = process.platform === 'darwin'

/**
 * Keys that differ by platform, as Stone and CodeMirror bind them: the Mac's
 * on a Mac, VS Code's Windows and Linux keys elsewhere. Scenarios press these
 * by name so the suite runs on both.
 */
export const KEYS = IS_MAC
  ? { docStart: 'Mod+ArrowUp', docEnd: 'Mod+ArrowDown', back: 'Ctrl+-', forward: 'Ctrl+Shift+-', findInSelection: 'Alt+Mod+L', keepCase: 'Alt+Mod+P' }
  : { docStart: 'Mod+Home', docEnd: 'Mod+End', back: 'Alt+ArrowLeft', forward: 'Alt+ArrowRight', findInSelection: 'Alt+L', keepCase: 'Alt+P' }

/**
 * For scenarios about what only macOS does: an app that stays running with no
 * window (elsewhere closing the last window quits Stone, and its control
 * server with it) and the application menu's own items.
 */
export const onMacIt = it.runIf(IS_MAC)

/**
 * A port nothing on this machine holds now, from the system, for a scenario's clipper. One picked from a fixed range
 * could be held by another scenario's clipper or by a connection the system gave it to, so the clipper never started
 * and the scenario waited on it in vain (decision 607).
 */
export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = net.createServer()
    probe.on('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as net.AddressInfo
      probe.close(() => resolve(port))
    })
  })
}
