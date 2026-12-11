/**
 * A notebook block's traceback (decision 169): it shows the block's own lines, named by the number its chip shows,
 * and none of the frames of the program Stone runs the session with. Real interpreters, no network.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { endAllSessions, inspectSession, runInSession } from '../../src/main/code-session'

afterAll(() => endAllSessions())

let seq = 0

async function block(notePath: string, code: string): Promise<{ code: number | null; count: number | null; printed: string }> {
  let printed = ''
  const result = await runInSession({
    id: `traceback-${++seq}`,
    lang: 'python',
    code,
    notePath,
    cwd: null,
    timeoutMs: 20_000,
    overrides: {},
    onChunk: (_stream, text) => (printed += text),
    onPhase: () => {}
  })
  return { code: result.code, count: result.count, printed }
}

describe('a Python notebook block that fails', () => {
  it('shows its own lines and none of the driver’s', async () => {
    const failed = await block('Tracebacks/Own.md', 'def half(x):\n    return x / 0\n\nhalf(4)')
    expect(failed.code).toBe(1)
    expect(failed.printed).toContain('Traceback (most recent call last):')
    expect(failed.printed).toContain('line 4, in <module>')
    expect(failed.printed).toContain('line 2, in half')
    expect(failed.printed).toContain('ZeroDivisionError: division by zero')
    expect(failed.printed).not.toContain('stone-session')
  }, 30_000)

  it('names the block by the number its chip shows, though the variables were read in between', async () => {
    const first = await block('Tracebacks/Count.md', 'x = 1')
    expect(first.count).toBe(1)
    expect(await inspectSession('Tracebacks/Count.md', 'python')).not.toBeNull()
    const second = await block('Tracebacks/Count.md', 'raise ValueError("no")')
    expect(second.count).toBe(2)
    expect(second.printed).toContain('File "<block 2>", line 1')
  }, 30_000)

  it('names the block in a syntax error too, with nothing of the driver', async () => {
    const broken = await block('Tracebacks/Syntax.md', 'x = (1,\ny = 2')
    expect(broken.code).toBe(1)
    expect(broken.printed).toMatch(/File "<block 1>", line \d/)
    expect(broken.printed).toContain('SyntaxError')
    expect(broken.printed).not.toContain('stone-session')
  }, 30_000)
})
