/**
 * A last sweep after every scenario has run. A test file whose worker is torn
 * down (a hook timeout, a crash) never reaches its afterAll, and the headless
 * copy it launched runs on unseen. Any copy still running in a session this
 * run created, and only this run, is stopped here, and the run fails naming it.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { lockOwnerPid } from '../../scripts/lib/processes.mjs'
import { RUN_ENV, sessionsOfRun } from './sessions'

const CLI = path.resolve(__dirname, '../../scripts/stone-ctl.mjs')

function runningCopy(session: string): number | null {
  try {
    const pid = lockOwnerPid(fs.readlinkSync(path.join(session, 'user-data', 'SingletonLock')))
    if (pid === null) return null
    process.kill(pid, 0)
    return pid
  } catch {
    return null
  }
}

export default function setup(): () => void {
  const run = `${process.pid}-${Date.now()}`
  process.env[RUN_ENV] = run
  return () => {
    const leaked: string[] = []
    for (const session of sessionsOfRun(os.tmpdir(), run)) {
      const pid = runningCopy(session)
      if (pid === null) continue
      spawnSync(process.execPath, [CLI, 'quit'], { env: { ...process.env, STONE_CTL_DIR: session }, timeout: 30_000 })
      leaked.push(`${session} (pid ${pid})`)
    }
    if (leaked.length > 0) {
      const copies = leaked.length === 1 ? 'a copy' : `${leaked.length} copies`
      throw new Error(`Scenarios left ${copies} of Stone running; stopped ${leaked.length === 1 ? 'it' : 'them'}:\n${leaked.join('\n')}`)
    }
  }
}
