/**
 * A running shell block in a notebook takes what is typed under it, through a named pipe (PROGRESS.md decision 516).
 * Its standard input was closed, so `read` got nothing and the block went on at once: a shell's `read` reads its
 * standard input itself, and a session's is the pipe that carries the next blocks. Real shells, no network.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { endAllSessions, runInSession, sendSessionInput } from '../../src/main/code-session'
import { openBlockInput } from '../../src/main/session-input'

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-shell-input-'))
afterAll(() => {
  endAllSessions()
  fs.rmSync(folder, { recursive: true, force: true })
})

const installed = (shell: string): boolean => spawnSync(shell, ['-c', 'exit 0']).status === 0
let seq = 0

/** Runs a block in the note's shell session, typing each of `lines` once it listens, then ending input on a null. */
async function typedInto(shell: string, notePath: string, code: string, lines: (string | null)[] = []) {
  const id = `shell-input-${++seq}`
  let out = ''
  const phases: string[] = []
  const result = await runInSession({
    id,
    lang: shell,
    code,
    notePath,
    cwd: null,
    timeoutMs: 20_000,
    overrides: {},
    onChunk: (stream, text) => (out += stream === 'in' ? '' : text),
    onPhase: (phase) => {
      phases.push(phase)
      if (phase !== 'reading') return
      lines.forEach((line, at) => setTimeout(() => expect(sendSessionInput(id, line)).toBe(true), 100 * (at + 1)))
    }
  })
  return { result, out, phases, id }
}

describe.each(['bash', 'zsh'])('a %s block in a notebook (decision 516)', (shell) => {
  it.runIf(installed(shell))('says it reads, apart from a block run on its own, and reads the lines typed under it', async () => {
    const { result, out, phases } = await typedInto(shell, `/v/${shell}-Read.md`, 'read -r name\necho "Hello, $name"', [
      'Ann\n'
    ])
    expect([result.code, out]).toEqual([0, 'Hello, Ann\n'])
    expect(phases).toContain('reading')
  }, 30_000)

  it.runIf(installed(shell))('reads to the end of its input once the input is ended', async () => {
    const { out } = await typedInto(shell, `/v/${shell}-End.md`, 'cat\necho done', ['a\n', 'b\n', null])
    expect(out).toBe('a\nb\ndone\n')
  }, 30_000)

  it.runIf(installed(shell))('is not held up when it reads nothing, and keeps the session’s variables', async () => {
    const asked = await typedInto(shell, `/v/${shell}-Keep.md`, 'read -r n', ['41\n'])
    expect(asked.result.code).toBe(0)
    const { out } = await typedInto(shell, `/v/${shell}-Keep.md`, 'echo $((n + 1))')
    expect(out).toBe('42\n')
  }, 30_000)

  it.runIf(installed(shell))('leaves a line one block did not read out of the next block', async () => {
    await typedInto(shell, `/v/${shell}-Stale.md`, 'sleep 0.5; echo one', ['stale\n'])
    const { out } = await typedInto(shell, `/v/${shell}-Stale.md`, 'read -r -t 1 x; echo "[$x]"')
    expect(out).toBe('[]\n')
  }, 30_000)

  it.runIf(installed(shell))('turns away input once the block has finished', async () => {
    const { id } = await typedInto(shell, `/v/${shell}-Done.md`, 'true')
    expect(sendSessionInput(id, 'late\n')).toBe(false)
  }, 30_000)
})

describe('a block’s pipe that Stone cannot open (decision 516)', () => {
  const makesPipes = spawnSync('sh', ['-c', 'command -v mkfifo']).status === 0

  it.runIf(makesPipes)('is taken away before the block is sent, so the block reads nothing rather than waiting', () => {
    const pipe = path.join(folder, 'input')
    expect(spawnSync('mkfifo', [pipe]).status).toBe(0)
    fs.chmodSync(pipe, 0)
    expect(openBlockInput(pipe)).toBeNull()
    expect(fs.existsSync(pipe)).toBe(false)
    expect(openBlockInput(pipe)).toBeNull()
  })
})
