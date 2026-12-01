/**
 * A last sweep after every scenario has run. A test file whose worker is torn
 * down (a hook timeout, a crash) never reaches its afterAll, and the headless
 * copy it launched runs on unseen. Any copy still running in a session this
 * run created is stopped here, and the run fails naming it.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { lockOwnerPid } from '../../scripts/lib/processes.mjs'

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
  const started = Date.now()
  return () => {
    const leaked: string[] = []
    for (const name of fs.readdirSync(os.tmpdir())) {
      if (!name.startsWith('stone-ui-')) continue
      const session = path.join(os.tmpdir(), name)
      if (fs.statSync(session).mtimeMs < started) continue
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
