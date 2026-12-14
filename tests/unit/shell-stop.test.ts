/**
 * Stopping a shell block in a notebook stops the block and keeps the session (third audit, files-search 8). The
 * driver did not answer the interrupt, so the shell, which runs no prompt, ended with its block, and with it every
 * variable the note's blocks had set. Real shells, no network.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { cancelSessionRun, endAllSessions, runInSession } from '../../src/main/code-session'

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-shell-stop-'))
afterAll(() => {
  endAllSessions()
  fs.rmSync(folder, { recursive: true, force: true })
})

const installed = (shell: string): boolean => spawnSync(shell, ['-c', 'exit 0']).status === 0
let seq = 0

/** Runs a block in the note's shell session, stopping it half a second after it starts when asked to. */
async function run(shell: string, notePath: string, code: string, stop = false) {
  const id = `shell-stop-${++seq}`
  let out = ''
  const result = await runInSession({
    id,
    lang: shell,
    code,
    notePath,
    cwd: folder,
    timeoutMs: 20_000,
    overrides: {},
    onChunk: (_stream, text) => (out += text),
    onPhase: (phase) => {
      if (stop && phase === 'listening') setTimeout(() => cancelSessionRun(id), 500)
    }
  })
  return { result, out }
}

describe.each(['bash', 'zsh'])('stopping a %s block in a notebook (third audit, files-search 8)', (shell) => {
  it.runIf(installed(shell))('stops the block where it is, and the next block has what the ones before set', async () => {
    const note = `/v/${shell}-Stop.md`
    await run(shell, note, 'A=5')
    const stopped = await run(shell, note, 'sleep 20\necho after', true)
    expect(stopped.result.cancelled).toBe(true)
    expect(stopped.result.ms).toBeLessThan(5000)
    expect(stopped.result.note ?? '').not.toMatch(/session ended/)
    expect(stopped.out).not.toContain('after')
    const next = await run(shell, note, 'echo "A is $A"')
    expect([next.result.code, next.out]).toEqual([0, 'A is 5\n'])
  }, 30_000)

  it.runIf(installed(shell))('stops a loop, and a block waiting for a line', async () => {
    const note = `/v/${shell}-Loop.md`
    const loop = await run(shell, note, 'B=7\nwhile true; do sleep 0.2; done\necho after', true)
    expect([loop.result.cancelled, loop.out]).toEqual([true, ''])
    const waiting = await run(shell, note, 'read -r line\necho "read $line"', true)
    expect([waiting.result.cancelled, waiting.out]).toEqual([true, ''])
    const next = await run(shell, note, 'echo "B is $B"')
    expect(next.out).toBe('B is 7\n')
  }, 30_000)

  it.runIf(installed(shell))('keeps what a block declares for the blocks after it', async () => {
    const note = `/v/${shell}-Declare.md`
    await run(shell, note, 'declare -i n=4')
    const next = await run(shell, note, 'n=n+1\necho "$n"')
    expect(next.out).toBe('5\n')
  }, 30_000)
})
