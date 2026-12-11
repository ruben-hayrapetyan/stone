/**
 * Node notebook blocks run as Chrome's console runs what is typed into it (PROGRESS.md decision 157): a block that
 * declares a `const`, a `let` or a class can be run again, and `await` works at the top of a block, as it does in
 * a block run on its own. Real Node, no network.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { endAllSessions, runInSession } from '../../src/main/code-session'

afterAll(() => endAllSessions())

let seq = 0

/** Runs a block in the note's Node session; resolves with what it printed and its exit code. */
async function run(notePath: string, code: string): Promise<{ out: string; err: string; code: number | null }> {
  let out = ''
  let err = ''
  const result = (await runInSession({
    id: `node-${++seq}`,
    lang: 'javascript',
    code,
    notePath,
    cwd: null,
    timeoutMs: 20_000,
    overrides: {},
    onChunk: (stream, text) => (stream === 'out' ? (out += text) : (err += text)),
    onPhase: () => {}
  })) as { code: number | null }
  return { out, err, code: result.code }
}

describe('a Node notebook block run again', () => {
  it('declares its const, let and class again, keeping the new values', async () => {
    const block = 'const y = 1\nlet z = 2\nclass Point {}\nconsole.log(y + z, Point.name)'
    expect(await run('Node/Again.md', block)).toEqual({ out: '3 Point\n', err: '', code: 0 })
    expect(await run('Node/Again.md', block.replace('y = 1', 'y = 10'))).toEqual({ out: '12 Point\n', err: '', code: 0 })
  }, 30_000)

  it('still sees what an earlier block declared', async () => {
    await run('Node/Shared.md', 'const base = 40')
    expect((await run('Node/Shared.md', 'base + 2')).out).toBe('42\n')
  }, 30_000)
})

describe('await at the top of a Node notebook block', () => {
  it('waits for the value, and keeps what the block declared with it', async () => {
    const first = await run('Node/Await.md', 'const n = await new Promise((resolve) => setTimeout(() => resolve(41), 50))\nconsole.log("got", n)')
    expect(first).toEqual({ out: 'got 41\n', err: '', code: 0 })
    expect((await run('Node/Await.md', 'n + 1')).out).toBe('42\n')
  }, 30_000)
})

describe('what a Node notebook block shows', () => {
  it('echoes the value of its last expression, as the console does, and nothing for undefined', async () => {
    expect((await run('Node/Value.md', '({ a: [1, 2], b: "two" })')).out).toBe("{ a: [ 1, 2 ], b: 'two' }\n")
    expect((await run('Node/Value.md', '1n + 2n')).out).toBe('3n\n')
    expect((await run('Node/Value.md', 'undefined')).out).toBe('')
  }, 30_000)

  it('fails with the line it failed on, then the error with the block’s own frames and not Stone’s', async () => {
    const result = await run('Node/Error.md', 'const ok = 1\nthrow new Error("boom")')
    expect(result.code).toBe(1)
    expect(result.err).toMatch(/^<block (\d+)>:2\nthrow new Error\("boom"\)\n {6}\^\n\nError: boom\n {4}at <block \1>:2:7\n$/)
  }, 30_000)

  it('points at the place a block that does not compile goes wrong', async () => {
    const result = await run('Node/Syntax.md', 'const fine = 1\nconst a = ;')
    expect(result.code).toBe(1)
    expect(result.err).toMatch(/^<block \d+>:2\nconst a = ;\n {10}\^\n\nSyntaxError: Unexpected token ';'\n$/)
  }, 30_000)

  it('fails with what was thrown when it is not an error', async () => {
    const result = await run('Node/Thrown.md', 'throw 5')
    expect(result.code).toBe(1)
    expect(result.err).toBe('5\n')
  }, 30_000)
})
