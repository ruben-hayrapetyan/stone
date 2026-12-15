/**
 * A tab that never closed keeps its undo history, caret and scroll however many other notes were shown meanwhile
 * (PROGRESS.md decision 650, the fourth audit's long-sessions 5). Only the 24 notes shown last were remembered, open
 * tab or not, so in a window of 30 tabs going through them was enough to lose the first's.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const lines = Array.from({ length: 400 }, (_, i) => `Line ${i + 1} of the note.`).join('\n')
const name = (i: number): string => `Notes/N${String(i).padStart(2, '0')}.md`

beforeAll(() => {
  writeVault(vault, Object.fromEntries(Array.from({ length: 26 }, (_, i) => [name(i), `# N${i}\n\n${lines}\n`])))
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): { content: string; selection: { line: number } | null } =>
  ok(dir, 'doc') as unknown as { content: string; selection: { line: number } | null }
const scrollTop = (): number => evalIn<number>(`document.querySelector('.note__scroll')?.scrollTop ?? -1`)

describe('a tab left open while 25 others were shown (decision 650)', () => {
  it('comes back with its caret, its scroll and the typing it can undo', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify(name(0)), '{"keep":true,"line":9}')
    const caret = await until(() => doc().selection?.line ?? 0, (line) => line > 5)
    ok(dir, 'type', 'TYPEDHERE ')
    evalIn(`document.querySelector('.note__scroll').scrollTop = 3000; true`)
    await until(scrollTop, (top) => top > 2000)
    const left = scrollTop()

    for (let i = 1; i <= 25; i++) ok(dir, 'call', 'openNote', JSON.stringify(name(i)), '{"newTab":true}')
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (path) => path === name(25))

    ok(dir, 'call', 'openNote', JSON.stringify(name(0)))
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (path) => path === name(0))
    await new Promise((r) => setTimeout(r, 500))
    expect.soft(Math.abs(scrollTop() - left)).toBeLessThan(40)
    expect.soft(doc().selection?.line).toBe(caret)
    ok(dir, 'press', 'Mod+z')
    await until(() => doc().content.includes('TYPEDHERE'), (typed) => !typed, 3_000)
  })
})
