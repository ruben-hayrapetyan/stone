/**
 * Stopping a copy of Stone for certain. A quit request is a request: under load
 * the app can take many seconds, and a copy that lost its window or its
 * control socket would otherwise live on holding the session's lock.
 */

/**
 * The pid in Chromium's `SingletonLock`, a symlink whose target is
 * `<hostname>-<pid>`. Hostnames contain hyphens, so the pid is the last part.
 */
export function lockOwnerPid(target) {
  const match = /^.*[^-]-([1-9]\d*)$/.exec(target)
  return match ? Number(match[1]) : null
}

/** Wait up to `ms` for the process to exit; true when it has. */
async function waitForExit(pid, system, ms, pollMs) {
  const deadline = system.now() + ms
  for (;;) {
    if (!system.isAlive(pid)) return true
    const left = deadline - system.now()
    if (left <= 0) return false
    await system.sleep(Math.min(pollMs, left))
  }
}

function signal(pid, system, name) {
  try {
    system.kill(pid, name)
  } catch {
    // It exited between the check and the signal, which is what was wanted.
  }
}

/**
 * Give the process `graceMs` to exit by itself, then ask with SIGTERM, then
 * force it with SIGKILL. Says which step it took: exited, terminated, killed,
 * or stuck when even SIGKILL left it running.
 */
export async function stopProcess(pid, system, { graceMs, termMs, killMs, pollMs }) {
  if (await waitForExit(pid, system, graceMs, pollMs)) return 'exited'
  signal(pid, system, 'SIGTERM')
  if (await waitForExit(pid, system, termMs, pollMs)) return 'terminated'
  signal(pid, system, 'SIGKILL')
  if (await waitForExit(pid, system, killMs, pollMs)) return 'killed'
  return 'stuck'
}

/** The real system, for the CLI. */
export const realSystem = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  isAlive(pid) {
    try {
      process.kill(pid, 0)
      return true
    } catch (error) {
      // EPERM means it exists but belongs to someone else.
      return error.code === 'EPERM'
    }
  },
  kill: (pid, name) => process.kill(pid, name)
}
