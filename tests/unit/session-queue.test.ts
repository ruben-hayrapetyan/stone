/**
 * A notebook session's queue (PROGRESS.md decision 153). A block that fails or is stopped takes the blocks queued
 * after it with it, as Jupyter's Run All stops at a failing cell; and a block waiting for a line the user types is
 * not running away, so the time limit waits with it. Real interpreters, no network.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { cancelSessionRun, endAllSessions, runInSession, sendSessionInput, type SessionPhase } from '../../src/main/code-session'

afterAll(() => endAllSessions())

let seq = 0
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Starts a block in the note's session without waiting for it, keeping what it prints and where it has got to. */
function block(notePath: string, code: string, timeoutMs = 20_000, lang = 'python') {
  const id = `queue-${++seq}`
  let printed = ''
  const phases: SessionPhase[] = []
  const done = runInSession({
    id,
    lang,
    code,
    notePath,
    cwd: null,
    timeoutMs,
    overrides: {},
    onChunk: (_stream, text) => (printed += text),
    onPhase: (phase) => phases.push(phase)
  })
  return { id, done, printed: () => printed, phases }
}

async function until(check: () => boolean, ms = 10_000): Promise<void> {
  const by = Date.now() + ms
  while (!check() && Date.now() < by) await wait(25)
}

describe('a block that fails or is stopped', () => {
  it('takes the blocks queued after it with it, and says why they did not run', async () => {
    const one = block('Queue/Fail.md', 'raise ValueError("no")')
    const two = block('Queue/Fail.md', 'print("two")')
    const three = block('Queue/Fail.md', 'print("three")')
    const [first, second, third] = await Promise.all([one.done, two.done, three.done])
    expect(first.code).toBe(1)
    for (const result of [second, third]) {
      expect(result.cancelled).toBe(true)
      expect(result.note).toBe('Not run, since a block before it failed.')
    }
    expect(two.printed() + three.printed()).toBe('')
  }, 30_000)

  it('leaves the session as it was for the next block run', async () => {
    const again = block('Queue/Fail.md', 'print("again")')
    const result = await again.done
    expect(result.code).toBe(0)
    expect(again.printed()).toBe('again\n')
  }, 30_000)

  it('takes them with it when it is stopped', async () => {
    const one = block('Queue/Stop.md', 'import time\ntime.sleep(10)')
    const two = block('Queue/Stop.md', 'print("two")')
    await until(() => one.phases.includes('running'))
    await wait(300)
    expect(cancelSessionRun(one.id)).toBe(true)
    const [first, second] = await Promise.all([one.done, two.done])
    expect(first.cancelled).toBe(true)
    expect(second.note).toBe('Not run, since a block before it was stopped.')
    expect(two.printed()).toBe('')
  }, 30_000)
})

describe('a block waiting for input', () => {
  it('is not stopped by the time limit while it waits, which starts again with the answer', async () => {
    const asking = block('Queue/Ask.md', 'name = input("Name: ")\nprint("hi", name)', 1500)
    await until(() => asking.phases.includes('input'))
    await wait(2500)
    expect(sendSessionInput(asking.id, 'Ada\n')).toBe(true)
    const result = await asking.done
    expect(result.timedOut).toBe(false)
    expect(asking.printed()).toContain('hi Ada')
  }, 30_000)
})

describe('a block that ends its session', () => {
  it('gives the exit code the session ended with, and the blocks queued after it are not run', async () => {
    const ends = block('Queue/Exit.md', 'import os\nos._exit(5)')
    const after = block('Queue/Exit.md', 'print("after")')
    const [ended, queued] = await Promise.all([ends.done, after.done])
    expect(ended.code).toBe(5)
    expect(ended.note).toBe('The Python session ended.')
    expect(queued.cancelled).toBe(true)
    expect(after.printed()).toBe('')
  }, 30_000)

  it('gives a shell’s exit code too', async () => {
    const result = await block('Queue/Exit.md', 'echo "out line"\nexit 2', 20_000, 'bash').done
    expect(result.code).toBe(2)
    expect(result.note).toBe('The Bash session ended.')
  }, 30_000)
})

describe('sys.exit in a Python block (decision 166)', () => {
  it('fails the block with the code given, as the program would exit, and the session goes on', async () => {
    const stopped = await block('Queue/SysExit.md', 'import sys\nsys.exit(3)').done
    expect(stopped.code).toBe(3)
    const next = block('Queue/SysExit.md', 'print("still here")')
    expect((await next.done).code).toBe(0)
    expect(next.printed()).toBe('still here\n')
  }, 30_000)

  it('shows a message given in place of a code and fails, and is done for sys.exit() and sys.exit(0)', async () => {
    const said = block('Queue/SysExit.md', 'import sys\nsys.exit("stopped here")')
    expect((await said.done).code).toBe(1)
    expect(said.printed()).toContain('stopped here')
    expect((await block('Queue/SysExit.md', 'import sys\nsys.exit(0)').done).code).toBe(0)
    expect((await block('Queue/SysExit.md', 'import sys\nsys.exit()').done).code).toBe(0)
  }, 30_000)
})
