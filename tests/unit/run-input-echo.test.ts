/**
 * A line typed into a running block shows between what the block printed before and its answer (PROGRESS.md decision
 * 580). Main sends it among the block's output, after what it held back, as the note's terminal would show it. The
 * note added it when main answered the call that carried it, and a block quick to answer had its answer there first:
 * `got moremore` for `more` typed into `read -r word; echo "got $word"`. Real interpreters, no network.
 */
import { spawnSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import { runCode, sendRunInput } from '../../src/main/run-code'
import { endAllSessions, runInSession, sendSessionInput } from '../../src/main/code-session'

afterAll(() => endAllSessions())

type Piece = [stream: string, text: string]
let seq = 0
const installed = (program: string, ...args: string[]): boolean => spawnSync(program, args).status === 0

/** The output as runs of one stream, so the order of the typed line and the answer shows. */
function recorder() {
  const pieces: Piece[] = []
  const onChunk = (stream: string, text: string): void => {
    const last = pieces[pieces.length - 1]
    if (last && last[0] === stream) last[1] += text
    else pieces.push([stream, text])
  }
  return { pieces, onChunk }
}

describe('a line typed into a running block, among its output (decision 580)', () => {
  it.runIf(installed('bash', '-c', 'exit 0'))('comes before the answer of a block run on its own', async () => {
    const { pieces, onChunk } = recorder()
    const id = `echo-${++seq}`
    const code = 'printf "Name? "; read -r name; echo "Hello, $name"'
    const run = runCode({ id, lang: 'bash', code, cwd: null, timeoutMs: 20_000, overrides: {}, host: null, onChunk })
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(sendRunInput(id, 'Ann\n')).toBe(true)
    await run
    expect(pieces).toEqual([
      ['out', 'Name? '],
      ['in', 'Ann\n'],
      ['out', 'Hello, Ann\n']
    ])
  }, 30_000)

  it.runIf(installed('bash', '-c', 'exit 0'))('comes after a whole line a shell session held back', async () => {
    const { pieces, onChunk } = recorder()
    const id = `echo-${++seq}`
    await runInSession({
      id,
      lang: 'bash',
      code: 'echo ready; read -r word; echo "got $word"',
      notePath: '/v/Echo.md',
      cwd: null,
      timeoutMs: 20_000,
      overrides: {},
      onChunk,
      onPhase: (phase) => {
        if (phase === 'reading') setTimeout(() => sendSessionInput(id, 'more\n'), 100)
      }
    })
    expect(pieces).toEqual([
      ['out', 'ready\n'],
      ['in', 'more\n'],
      ['out', 'got more\n']
    ])
  }, 30_000)

  it.runIf(installed('python3', '-c', 'pass'))('comes after the prompt of a Python session’s input()', async () => {
    const { pieces, onChunk } = recorder()
    const id = `echo-${++seq}`
    await runInSession({
      id,
      lang: 'python',
      code: 'name = input("Name: ")\nprint("Hi", name)',
      notePath: '/v/EchoAsk.md',
      cwd: null,
      timeoutMs: 20_000,
      overrides: {},
      onChunk,
      onPhase: (phase) => {
        if (phase === 'input') setTimeout(() => sendSessionInput(id, 'Ada\n'), 20)
      }
    })
    expect(pieces).toEqual([
      ['out', 'Name: '],
      ['in', 'Ada\n'],
      ['out', 'Hi Ada\n']
    ])
  }, 30_000)

  it.runIf(installed('bash', '-c', 'exit 0'))('is nothing when the input is ended', async () => {
    const { pieces, onChunk } = recorder()
    const id = `echo-${++seq}`
    const code = 'cat; echo end'
    const run = runCode({ id, lang: 'bash', code, cwd: null, timeoutMs: 20_000, overrides: {}, host: null, onChunk })
    await new Promise((resolve) => setTimeout(resolve, 300))
    expect(sendRunInput(id, null)).toBe(true)
    await run
    expect(pieces).toEqual([['out', 'end\n']])
  }, 30_000)
})
