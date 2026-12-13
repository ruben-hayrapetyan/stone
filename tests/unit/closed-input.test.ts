/**
 * A program that exits before taking what Stone writes to it is told so, rather than the error raised in the main
 * process (PROGRESS.md decision 451). Writing to a program that has gone fails with EPIPE, and a write with nothing
 * listening for its failure throws it out of the main process. A notebook session whose program could not start, and
 * Claude Code exiting before reading a long prompt, did that. Running a block and formatting code already listened.
 */
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { PassThrough } from 'node:stream'
import { afterAll, describe, expect, it, vi } from 'vitest'

/** A session's program, as spawn gives it back, that the test ends itself. */
class FakeChild extends EventEmitter {
  stdin = new PassThrough()
  stdout = new PassThrough()
  stderr = new PassThrough()
  pid = undefined
  kill(): boolean {
    return true
  }
}

const spawned: FakeChild[] = []

vi.mock('node:child_process', async (actual) => {
  const real = await actual<typeof import('node:child_process')>()
  return {
    ...real,
    spawn: (command: string, args: string[], options: object) => {
      if (!String(args?.[1] ?? '').includes('stone-fake-session')) return real.spawn(command, args, options)
      const child = new FakeChild()
      spawned.push(child)
      return child
    }
  }
})

const { endAllSessions, runInSession } = await import('../../src/main/code-session')
const { run } = await import('../../src/main/claude')

afterAll(() => endAllSessions())

const epipe = (): Error => Object.assign(new Error('write EPIPE'), { code: 'EPIPE', errno: -32, syscall: 'write' })

describe('a program that exits before taking what Stone writes to it (decision 451)', () => {
  it('in a notebook session, is reported as ended, with nothing thrown out of the main process', async () => {
    const running = runInSession({
      id: 'closed-1',
      lang: 'python',
      code: 'print(1)',
      notePath: 'Closed/Notebook.md',
      cwd: null,
      timeoutMs: 20_000,
      overrides: { python: 'stone-fake-session {file}' },
      onChunk: () => {},
      onPhase: () => {}
    })
    await vi.waitFor(() => expect(spawned).toHaveLength(1))
    const child = spawned[0]
    expect(() => child.stdin.emit('error', epipe())).not.toThrow()
    child.emit('close', 1, null)
    await expect(running).rejects.toThrow('The Python session ended before it could be used.')
  })

  it('from Claude Code, given a prompt longer than a pipe holds, is reported by its exit', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-closed-input-'))
    const binary = path.join(dir, 'claude')
    fs.writeFileSync(binary, '#!/bin/sh\nexit 3\n', { mode: 0o755 })
    const errors: unknown[] = []
    const listen = (error: unknown): void => void errors.push(error)
    process.on('uncaughtException', listen)
    try {
      const asked = run({
        id: 'closed-2',
        mode: 'text',
        prompt: 'x'.repeat(4_000_000),
        model: 'sonnet',
        binaryOverride: binary,
        cwd: dir,
        onChunk: () => {}
      })
      await expect(asked).rejects.toThrow('Claude exited with code 3.')
      await new Promise((resolve) => setTimeout(resolve, 200))
      expect(errors).toEqual([])
    } finally {
      process.off('uncaughtException', listen)
      fs.rmSync(dir, { recursive: true, force: true })
    }
  })
})
