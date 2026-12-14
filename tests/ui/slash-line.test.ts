/**
 * A block picked from the slash menu after words on a line keeps the words (third audit, editor 2). The block took
 * the line from its start to the slash, so `Keep these words. /heading 2` left `## `, and `/to-do` in a callout took
 * the task out of it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Plain.md': 'Start\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Plain.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const lines = (): string[] => (ok(dir, 'doc').content as string).split('\n')

/** Type a slash command where the caret is and pick `label`, once the menu has it first. */
async function pick(command: string, label: string): Promise<void> {
  ok(dir, 'type', command)
  const chosen = "document.querySelector('.cm-tooltip-autocomplete li[aria-selected] .cm-completionLabel')?.textContent"
  await until(() => evalIn<string | null>(chosen), (text) => text === label, 5000)
  ok(dir, 'press', 'Enter')
}

describe('a block picked from the slash menu after words (third audit, editor 2)', () => {
  it('turns the line into a heading and keeps its words', async () => {
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'select', '18', '--text', 'Keep these words. \n')
    await pick('/heading 2', 'Heading 2')
    await until(lines, (now) => now[0].startsWith('#'))
    expect(lines()[0]).toBe('## Keep these words.')
  })

  it('makes a task inside the callout the line is in', async () => {
    ok(dir, 'select', '15', '--text', '> [!tip] Tip\n> \n')
    await pick('/to-do', 'To-do')
    await until(lines, (now) => now[1].includes('[ ]'))
    expect(lines().slice(0, 2)).toEqual(['> [!tip] Tip', '> - [ ] '])
  })
})
