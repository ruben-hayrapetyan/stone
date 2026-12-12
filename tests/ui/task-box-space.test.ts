/**
 * `- [x]done`, with no space after the box, is a list item and not a task (PROGRESS.md decision 298). The editor
 * drew a ticked box in front of it, and the Tasks panel listed "done" as done.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'List.md': 'Intro.\n\n- [x]done\n- [ ] real\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a box with a word against it (decision 298)', () => {
  it('is drawn as no task in the editor, beside a real one', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('List.md'))
    ok(dir, 'run', 'focus-tree')
    await until(() => evalIn<number>("document.querySelectorAll('.note .cm-checkbox').length"), (count) => count > 0, 8000)
    expect(evalIn<number>("document.querySelectorAll('.note .cm-checkbox').length")).toBe(1)
  })
})
