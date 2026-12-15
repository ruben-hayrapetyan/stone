/**
 * A Java notebook block's error names the block and the line in it (decision 649, the fourth audit's figures-outputs
 * 11), as Python's and Node's do, where it named jshell's own snippet numbers: `at (#11:1)`. Real jshell, no network.
 */
import { spawnSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import { endAllSessions, inspectSession, runInSession } from '../../src/main/code-session'

afterAll(() => endAllSessions())

const hasJshell = spawnSync('sh', ['-c', 'command -v jshell']).status === 0
let seq = 0

async function block(notePath: string, code: string): Promise<{ code: number | null; printed: string }> {
  let printed = ''
  const result = await runInSession({
    id: `java-lines-${++seq}`,
    lang: 'java',
    code,
    notePath,
    cwd: null,
    timeoutMs: 60_000,
    overrides: {},
    onChunk: (_stream, text) => (printed += text),
    onPhase: () => {}
  })
  return { code: result.code, printed }
}

describe.skipIf(!hasJshell)('a Java notebook block that fails (decision 649)', () => {
  it('names the block and the line the exception came from, and the variable by its own name', async () => {
    const failed = await block('JavaLines/Own.md', 'String s = null;\nint n = 2;\ns.length();')
    expect(failed.code).toBe(1)
    expect(failed.printed).toContain('at (<block 1>:3)')
    expect(failed.printed).toContain('because "s" is null')
    expect(failed.printed).not.toMatch(/#\d+:\d+|\$JShell\$/)
  }, 90_000)

  it('names a method an earlier block declared by that block’s line', async () => {
    const box = 'class Box {\n  int get() {\n    String s = null;\n    return s.length();\n  }\n}'
    expect((await block('JavaLines/Two.md', box)).code).toBe(0)
    const failed = await block('JavaLines/Two.md', 'int a = 1;\nBox b = new Box();\n\nb.get();')
    expect(failed.printed).toContain('at Box.get (<block 1>:4)')
    expect(failed.printed).toContain('at (<block 2>:4)')
  }, 90_000)

  it('prints nothing of the anchor, and leaves nothing of it among the variables', async () => {
    const ran = await block('JavaLines/Quiet.md', 'int x = 5;\nSystem.out.println("x is " + x);')
    expect(ran.printed).toBe('x is 5\n')
    const names = ((await inspectSession('JavaLines/Quiet.md', 'java')) ?? []).map((v) => v.name)
    expect(names).toEqual(['x'])
  }, 90_000)
})
