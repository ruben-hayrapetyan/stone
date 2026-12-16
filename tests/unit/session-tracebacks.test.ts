/**
 * A notebook block's traceback (decision 169): it shows the block's own lines, named by the number its chip shows,
 * and none of the frames of the program Stone runs the session with. Real interpreters, no network.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { endAllSessions, inspectSession, runInSession } from '../../src/main/code-session'
import { runCode } from '../../src/main/run-code'

afterAll(() => endAllSessions())

let seq = 0

async function block(
  notePath: string,
  code: string,
  lang = 'python'
): Promise<{ code: number | null; count: number | null; printed: string }> {
  let printed = ''
  const result = await runInSession({
    id: `traceback-${++seq}`,
    lang,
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

  it('shows the line of code under each of its frames, as Jupyter does (decision 687)', async () => {
    await block('Tracebacks/Lines.md', 'def half(x):\n    return x / 0')
    const failed = await block('Tracebacks/Lines.md', 'y = 1\nhalf(y)')
    expect(failed.printed).toContain('File "<block 2>", line 2, in <module>\n    half(y)\n')
    expect(failed.printed).toContain('File "<block 1>", line 2, in half\n    return x / 0\n')
  }, 30_000)

  it('names the block in a syntax error too, with nothing of the driver', async () => {
    const broken = await block('Tracebacks/Syntax.md', 'x = (1,\ny = 2')
    expect(broken.code).toBe(1)
    expect(broken.printed).toMatch(/File "<block 1>", line \d/)
    expect(broken.printed).toContain('SyntaxError')
    expect(broken.printed).not.toContain('stone-session')
  }, 30_000)
})

describe('a Node notebook block that fails (the fourth audit’s figures-outputs 17, decision 686)', () => {
  it('names the block by the number its chip shows, the session’s start not counted', async () => {
    const first = await block('Tracebacks/NodeCount.md', 'const x = 1', 'javascript')
    expect(first.count).toBe(1)
    const second = await block('Tracebacks/NodeCount.md', 'throw new Error("stop here")', 'javascript')
    expect(second.count).toBe(2)
    expect(second.printed).toMatch(/^<block 2>:1\nthrow new Error\("stop here"\)\n {6}\^/)
    expect(second.printed).toContain('at <block 2>:1:7')
    expect(second.printed).not.toContain('<block 3>')
  }, 30_000)

  it('names a block that will not compile by its chip’s number too', async () => {
    const broken = await block('Tracebacks/NodeSyntax.md', 'const z = 1 +* 2', 'javascript')
    expect(broken.count).toBe(1)
    expect(broken.printed).toMatch(/^<block 1>:1\nconst z = 1 \+\* 2\n {13}\^/)
    expect(broken.printed).toContain('SyntaxError')
  }, 30_000)

  it('points past the end of the block’s last line when it ends too soon, not at a line it lacks', async () => {
    const short = await block('Tracebacks/NodeShort.md', 'const y = [1,\n  2,', 'javascript')
    expect(short.printed).toMatch(/^<block 1>:2\n  2,\n {4}\^/)
    expect(short.printed).toContain('SyntaxError: Unexpected end of input')
  }, 30_000)
})

describe('a Python block run on its own that fails (decision 687)', () => {
  it('names the file it was run from without the scratch folder, which is gone once it ends', async () => {
    let printed = ''
    await runCode({
      id: `traceback-own-${++seq}`,
      lang: 'python',
      code: 'def f(x):\n    return x / 0\n\nf(1)',
      cwd: null,
      timeoutMs: 20_000,
      overrides: {},
      host: null,
      onChunk: (_stream, text) => (printed += text)
    })
    expect(printed).toMatch(/File "main\.py", line 4, in <module>\n\s+f\(1\)\n/)
    expect(printed).not.toContain('stone-run-')
  }, 30_000)
})
