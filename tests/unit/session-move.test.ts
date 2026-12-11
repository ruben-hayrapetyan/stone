/**
 * A note's notebook sessions follow it when it is renamed or moved (decision 169), as its tabs do: the session
 * left under the old path ran on, holding what the note's blocks declared, while the note started a new one.
 * Real interpreters, no network.
 */
import { afterAll, describe, expect, it } from 'vitest'
import { endAllSessions, listSessions, moveSessions, runInSession } from '../../src/main/code-session'

afterAll(() => endAllSessions())

let seq = 0

async function block(notePath: string, code: string): Promise<string> {
  let printed = ''
  await runInSession({
    id: `move-${++seq}`,
    lang: 'python',
    code,
    notePath,
    cwd: null,
    timeoutMs: 20_000,
    overrides: {},
    onChunk: (_stream, text) => (printed += text),
    onPhase: () => {}
  })
  return printed
}

const notes = (): string[] => listSessions().map((session) => session.notePath).sort()

describe('a note’s session when the note moves', () => {
  it('goes with a renamed note, keeping what its blocks declared', async () => {
    await block('Moves/Draft.md', 'x = 41')
    moveSessions({ kind: 'note', from: 'Moves/Draft.md', to: 'Moves/Plan.md' })
    expect(notes()).toContain('Moves/Plan.md')
    expect(notes()).not.toContain('Moves/Draft.md')
    expect(await block('Moves/Plan.md', 'print(x + 1)')).toBe('42\n')
  }, 30_000)

  it('goes with every note inside a moved folder, and leaves the rest', async () => {
    await block('Work/Site.md', 'y = 7')
    await block('Elsewhere.md', 'z = 1')
    moveSessions({ kind: 'folder', from: 'Work', to: 'Archive/Work' })
    expect(notes()).toEqual(expect.arrayContaining(['Archive/Work/Site.md', 'Elsewhere.md']))
    expect(notes()).not.toContain('Work/Site.md')
    expect(await block('Archive/Work/Site.md', 'print(y)')).toBe('7\n')
  }, 30_000)
})
