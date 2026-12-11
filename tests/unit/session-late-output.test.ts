/**
 * What a notebook session prints after the block that set it going has finished (PROGRESS.md decision 152): a
 * timer's output in Node, or a shell's background job. It used to be thrown away; it now goes to the block that
 * ran last, whose output it belongs with, unless another block is running by then, which gets it. Real
 * interpreters, no network.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { endAllSessions, runInSession } from '../../src/main/code-session'

afterAll(() => endAllSessions())

let seq = 0
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Runs a block in the note's session, collecting everything sent to it, then and later. */
function block(lang: string, notePath: string, code: string): { done: Promise<unknown>; printed: () => string } {
  let printed = ''
  const done = runInSession({
    id: `late-${++seq}`,
    lang,
    code,
    notePath,
    cwd: null,
    timeoutMs: 20_000,
    overrides: {},
    onChunk: (_stream, text) => (printed += text),
    onPhase: () => {}
  })
  return { done, printed: () => printed }
}

async function until(read: () => string, wanted: string, ms = 5000): Promise<void> {
  const by = Date.now() + ms
  while (!read().includes(wanted) && Date.now() < by) await wait(25)
}

describe('output printed after a block has finished', () => {
  it('goes to that block in a Node notebook', async () => {
    const first = block('javascript', 'Late/Node.md', 'setTimeout(() => console.log("late"), 300); console.log("early")')
    await first.done
    expect(first.printed()).toBe('early\n')
    await until(first.printed, 'late')
    expect(first.printed()).toBe('early\nlate\n')
  }, 30_000)

  it('goes to the block running by then, when there is one', async () => {
    const first = block('javascript', 'Late/Queue.md', 'setTimeout(() => console.log("from the first"), 300); 1')
    await first.done
    const second = block('javascript', 'Late/Queue.md', 'new Promise((resolve) => setTimeout(() => resolve("second done"), 800))')
    await second.done
    expect(second.printed()).toContain('from the first')
    expect(first.printed()).not.toContain('from the first')
  }, 30_000)

  it('goes to that block for a shell’s background job', async () => {
    const first = block('bash', 'Late/Shell.md', '(sleep 0.3; echo later) &\necho now')
    await first.done
    await until(first.printed, 'later')
    expect(first.printed()).toBe('now\nlater\n')
  }, 30_000)
})
