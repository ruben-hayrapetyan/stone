/**
 * A Python block stopped while its `input()` waits shows its own traceback, on a line of its own (PROGRESS.md
 * decision 592, the third audit's files-search 16). It printed Stone's driver too, `File ".../stone-session.py", line
 * 21, in readline`, which decision 169 keeps out of a block's tracebacks, and the traceback ran into the prompt:
 * `Name? Traceback …`. Real interpreters, no network.
 */
import { spawnSync } from 'node:child_process'
import { afterAll, describe, expect, it } from 'vitest'
import { cancelSessionRun, endAllSessions, runInSession, type SessionPhase } from '../../src/main/code-session'

afterAll(() => endAllSessions())

const installed = spawnSync('python3', ['-c', 'pass']).status === 0
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

describe.runIf(installed)('a Python block stopped at input() (decision 592)', () => {
  it('shows only the block’s own frames, starting on the line after the prompt', async () => {
    let shown = ''
    const phases: SessionPhase[] = []
    const id = 'stop-input-1'
    const done = runInSession({
      id,
      lang: 'python',
      code: 'name = input("Name? ")\nprint(name)',
      notePath: '/v/StopInput.md',
      cwd: null,
      timeoutMs: 20_000,
      overrides: {},
      onChunk: (_stream, text) => (shown += text),
      onPhase: (phase) => phases.push(phase)
    })
    const by = Date.now() + 10_000
    while (!phases.includes('input') && Date.now() < by) await wait(25)
    expect(cancelSessionRun(id)).toBe(true)
    await done
    expect(shown).toMatch(/^Name\? \nTraceback \(most recent call last\):\n {2}File "<block 1>", line 1, in <module>\n/)
    expect(shown).not.toContain('stone-session')
    expect(shown.trimEnd().split('\n').at(-1)).toBe('KeyboardInterrupt')
  }, 30_000)

  it('still shows a library’s frames under the block’s, which are part of what went wrong', async () => {
    let shown = ''
    await runInSession({
      id: 'stop-input-2',
      lang: 'python',
      code: 'import json\njson.loads("{")',
      notePath: '/v/StopInput.md',
      cwd: null,
      timeoutMs: 20_000,
      overrides: {},
      onChunk: (_stream, text) => (shown += text),
      onPhase: () => {}
    })
    expect(shown).toContain('File "<block 2>", line 2')
    expect(shown).toMatch(/json[/\\]decoder\.py/)
  }, 30_000)
})
