/**
 * What the app looked like when a scenario's wait gave up. Rare failures in
 * full runs could not be explained afterwards; each one now leaves a folder
 * under test-results/ui with the app's state, its screen and its logs.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { expect } from 'vitest'
import { RUN_ENV } from './sessions'

const ROOT = path.resolve(__dirname, '../..')
const CLI = path.join(ROOT, 'scripts/stone-ctl.mjs')
const EVIDENCE_ROOT = path.join(ROOT, 'test-results', 'ui')
// Short, so a hung app still leaves its folder before the test's own timeout.
const CAPTURE_MS = 5000
const OUTPUT_LINES = 200

function capture(session: string, args: string[]): { code: number; text: string } {
  const run = spawnSync(process.execPath, [CLI, ...args], {
    env: { ...process.env, STONE_CTL_DIR: session },
    encoding: 'utf8',
    timeout: CAPTURE_MS
  })
  const text = [run.stdout, run.stderr, run.error ? String(run.error) : ''].filter(Boolean).join('\n')
  return { code: run.status ?? -1, text }
}

function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 80)
}

function freshFolder(): string {
  const test = slug(expect.getState().currentTestName ?? 'outside-a-test')
  const base = path.join(EVIDENCE_ROOT, process.env[RUN_ENV] ?? 'single', test)
  let folder = base
  for (let n = 2; fs.existsSync(folder); n++) folder = `${base}-${n}`
  fs.mkdirSync(folder, { recursive: true })
  return folder
}

function lastLines(file: string, count: number): string {
  try {
    return fs.readFileSync(file, 'utf8').split('\n').slice(-count).join('\n')
  } catch (error) {
    return `Could not read ${file}: ${String(error)}`
  }
}

function stateOf(session: string): string {
  const run = capture(session, ['state', '--json'])
  if (run.code !== 0) return JSON.stringify({ error: run.text || `stone-ctl state exited ${run.code}` }, null, 2)
  return JSON.stringify(JSON.parse(run.text), null, 2)
}

/** Save the session's state, screen and logs, and return the folder; never throws, so the wait's own message survives. */
export function saveEvidence(session: string): string | null {
  try {
    const folder = freshFolder()
    fs.writeFileSync(path.join(folder, 'state.json'), stateOf(session))
    fs.writeFileSync(path.join(folder, 'screen.txt'), capture(session, ['snapshot']).text)
    const shot = capture(session, ['shot', path.join(folder, 'screen.png')])
    if (shot.code !== 0) fs.writeFileSync(path.join(folder, 'screen-error.txt'), shot.text)
    fs.writeFileSync(path.join(folder, 'console.txt'), capture(session, ['logs']).text)
    fs.writeFileSync(path.join(folder, 'app-output.txt'), lastLines(path.join(session, 'app.log'), OUTPUT_LINES))
    return folder
  } catch {
    return null
  }
}
