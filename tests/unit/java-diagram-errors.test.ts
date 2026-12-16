/**
 * What Diagram says when a Java block cannot be drawn (PROGRESS.md decision 690, the fourth audit's figures-outputs
 * 21). A block that would not compile below one that threw ran two messages together, "… location: class Java block
 * 1 above it threw …", and a throw named jshell's wrapper, `"REPL.$JShell$8.s"`, and no place. Real Java, no network.
 */
import { spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { objectDiagram } from '../../src/main/java-objects'

const hasJava = spawnSync('sh', ['-c', 'command -v java']).status === 0

async function failure(code: string, prelude: string[] = []): Promise<string> {
  try {
    await objectDiagram({ code, prelude, cwd: null, timeoutMs: 60_000 })
  } catch (error) {
    return (error as Error).message
  }
  throw new Error('The block was drawn')
}

describe.skipIf(!hasJava)('a Java block that cannot be drawn (decision 690)', () => {
  it('says what a block above did as a sentence of its own', async () => {
    const said = await failure('int x = y + 1;', ['String s = null;\ns.length();'])
    expect(said).toContain('cannot find symbol')
    expect(said).not.toMatch(/location: class\s*Java block/)
    expect(said).toMatch(/variable y\. Java block 1 above it threw java\.lang\.NullPointerException\.$/)
  }, 60_000)

  it('names the line a throw came from and the variable by its own name', async () => {
    const said = await failure('String s = null;\nint n = s.length();')
    expect(said).toContain('threw java.lang.NullPointerException at `int n = s.length();`')
    expect(said).toContain('because "s" is null')
    expect(said).not.toMatch(/REPL|\$JShell/)
  }, 60_000)
})
