/**
 * Input for running programs (PROGRESS.md decision 96): a one-off run keeps
 * its standard input open for what the user types, and a Python notebook
 * session asks for each line through its own protocol. Real interpreters, no
 * network.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { runCode, sendRunInput } from '../../src/main/run-code'
import { endAllSessions, runInSession, sendSessionInput } from '../../src/main/code-session'

afterAll(() => endAllSessions())

let seq = 0
const nextId = (): string => `input-test-${++seq}`
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Runs a block on its own, sending each line in `lines` after `gapMs`, then ending input if asked. */
async function oneOff(lang: string, code: string, lines: string[], opts: { end?: boolean; gapMs?: number; timeoutMs?: number } = {}) {
  const id = nextId()
  let out = ''
  // The program's own output: the lines typed come back among it too (decision 580).
  const onChunk = (stream: string, text: string): void => {
    if (stream !== 'in') out += text
  }
  const run = runCode({ id, lang, code, cwd: null, timeoutMs: opts.timeoutMs ?? 20_000, overrides: {}, host: null, onChunk })
  for (const line of lines) {
    await wait(opts.gapMs ?? 50)
    expect(sendRunInput(id, line)).toBe(true)
  }
  if (opts.end) sendRunInput(id, null)
  const result = await run
  return { result, out }
}

describe('input for a block run on its own', () => {
  it('gives a program the lines typed while it runs', async () => {
    const { result, out } = await oneOff('python', 'a = input("Name: ")\nb = input("Age: ")\nprint(f"{a} is {b}")', ['Ada\n', '36\n'])
    expect(result.code).toBe(0)
    expect(out).toBe('Name: Age: Ada is 36\n')
  }, 30_000)

  it('ends a program’s input when asked, so one that reads to the end finishes', async () => {
    const { result, out } = await oneOff('bash', 'tr a-z A-Z', ['one\n', 'two\n'], { end: true })
    expect(result.code).toBe(0)
    expect(out).toBe('ONE\nTWO\n')
  }, 30_000)

  it('does not hold up a program that never reads', async () => {
    const { result, out } = await oneOff('python', 'print("hi")', [])
    expect(result.code).toBe(0)
    expect(out).toBe('hi\n')
  }, 30_000)

  it('starts the time limit again with each line, since a person is answering', async () => {
    const { result, out } = await oneOff('python', 'for _ in range(3): print(input())', ['a\n', 'b\n', 'c\n'], { gapMs: 900, timeoutMs: 1500 })
    expect(result.timedOut).toBe(false)
    expect(out).toBe('a\nb\nc\n')
  }, 30_000)

  it('turns away input for a run that is not going, or that has finished', async () => {
    expect(sendRunInput('no-such-run', 'x\n')).toBe(false)
    const id = nextId()
    await runCode({ id, lang: 'python', code: 'pass', cwd: null, timeoutMs: 20_000, overrides: {}, host: null, onChunk: () => {} })
    expect(sendRunInput(id, 'x\n')).toBe(false)
  }, 30_000)
})

/** Runs a block in a Python session, answering each request for input from `answers` in turn. */
async function inSession(notePath: string, code: string, answers: (string | null)[]) {
  const id = nextId()
  let out = ''
  const phases: string[] = []
  const queue = [...answers]
  const result = await runInSession({
    id,
    lang: 'python',
    code,
    notePath,
    cwd: null,
    timeoutMs: 20_000,
    overrides: {},
    onChunk: (stream, text) => (out += stream === 'in' ? '' : text),
    onPhase: (phase) => {
      phases.push(phase)
      if (phase === 'input') {
        expect(queue.length).toBeGreaterThan(0)
        setTimeout(() => expect(sendSessionInput(id, queue.shift() as string | null)).toBe(true), 20)
      }
    }
  })
  return { result, out, phases, id }
}

describe('input in a Python notebook session', () => {
  it('asks the note for each line input() reads, and shows only the program’s own output', async () => {
    const { result, out, phases } = await inSession('/v/Ask.md', 'name = input("Name: ")\nprint("Hi", name)\nname', ['Ada\n'])
    expect(result.code).toBe(0)
    expect(out).toBe("Name: Hi Ada\n'Ada'\n")
    expect(phases).toEqual(['starting', 'running', 'input', 'running'])
  }, 30_000)

  it('keeps what the session holds between blocks that asked for input', async () => {
    await inSession('/v/Keep.md', 'n = int(input())', ['41\n'])
    const { out } = await inSession('/v/Keep.md', 'print(n + 1)', [])
    expect(out).toBe('42\n')
  }, 30_000)

  it('gives the block an end of input when the user ends it, and asks again in the next block', async () => {
    const ended = await inSession('/v/End.md', 'import sys\nprint(repr(sys.stdin.read()))', ['a\n', 'b\n', null])
    expect(ended.out).toBe("'a\\nb\\n'\n")
    const eof = await inSession('/v/End.md', 'input()', [null])
    expect(eof.result.code).toBe(1)
    expect(eof.out).toContain('EOFError')
    const again = await inSession('/v/End.md', 'print(input())', ['back\n'])
    expect(again.out).toBe('back\n')
  }, 30_000)

  it('turns away input when the block is not waiting for any', async () => {
    const { id } = await inSession('/v/Quiet.md', 'x = 1', [])
    expect(sendSessionInput(id, 'x\n')).toBe(false)
    expect(sendSessionInput('no-such-run', 'x\n')).toBe(false)
  }, 30_000)
})
