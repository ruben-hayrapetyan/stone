/**
 * A block that prints past the limit (decision 173) shows the end of what it printed once it has ended, the part
 * that usually matters, after a line saying how much was skipped. Real interpreters, no network.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { runCode } from '../../src/main/run-code'
import { endAllSessions, runInSession } from '../../src/main/code-session'

afterAll(() => endAllSessions())

const LOUD = 'for i in range(60000):\n    print("line", i)\nprint("THE END")'

describe('a block that prints past the limit', () => {
  it('on its own, shows the head, then how much was skipped, then the end', async () => {
    let printed = ''
    const result = await runCode({ id: 'tail-1', lang: 'python', code: LOUD, cwd: null, timeoutMs: 30_000, overrides: {}, host: null, onChunk: (_s, text) => (printed += text) })
    expect(result.code).toBe(0)
    expect(printed.startsWith('line 0\n')).toBe(true)
    expect(printed).toMatch(/of output skipped/)
    expect(printed.endsWith('line 59999\nTHE END\n')).toBe(true)
  }, 60_000)

  it('in a notebook session, the same', async () => {
    let printed = ''
    const result = await runInSession({
      id: 'tail-2',
      lang: 'python',
      code: LOUD,
      notePath: 'Tail/Loud.md',
      cwd: null,
      timeoutMs: 30_000,
      overrides: {},
      onChunk: (_s, text) => (printed += text),
      onPhase: () => {}
    })
    expect(result.code).toBe(0)
    expect(printed.startsWith('line 0\n')).toBe(true)
    expect(printed).toMatch(/of output skipped/)
    expect(printed.endsWith('line 59999\nTHE END\n')).toBe(true)
  }, 60_000)
})
