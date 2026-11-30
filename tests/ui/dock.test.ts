import { execFileSync, spawn } from 'node:child_process'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { ctl, newSession } from './ctl'

const { dir, vault } = newSession()

afterAll(() => {
  ctl(dir, 'quit')
})

/** The type macOS gives a running app; "Foreground" is the one with a Dock icon. */
function appType(pid: number): string | null {
  const list = execFileSync('lsappinfo', ['list'], { encoding: 'utf8' })
  return new RegExp(`pid = ${pid} type="([^"]+)"`).exec(list)?.[1] ?? null
}

function childPid(parent: number): number | null {
  try {
    const out = execFileSync('pgrep', ['-P', String(parent)], { encoding: 'utf8' }).trim()
    return out ? Number(out.split('\n')[0]) : null
  } catch {
    return null
  }
}

describe.runIf(process.platform === 'darwin')('a headless launch', () => {
  it('never becomes a Dock app, not even while starting, so nothing bounces in the Dock', async () => {
    const cli = spawn(process.execPath, [path.resolve(__dirname, '../../scripts/stone-ctl.mjs'), 'launch', '--vault', vault, '--json'], {
      env: { ...process.env, STONE_CTL_DIR: dir },
      stdio: 'ignore'
    })
    const finished = new Promise((done) => cli.on('exit', done))

    const seen = new Set<string>()
    let app: number | null = null
    let running = true
    void finished.then(() => (running = false))
    while (running) {
      app ??= childPid(cli.pid!)
      if (app) {
        const type = appType(app)
        if (type) seen.add(type)
      }
      await new Promise((r) => setTimeout(r, 20))
    }

    expect(app).not.toBeNull()
    expect(seen.size).toBeGreaterThan(0)
    expect([...seen]).not.toContain('Foreground')
  }, 120_000)
})
