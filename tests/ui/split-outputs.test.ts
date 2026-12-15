/**
 * Both splits of one note show each output under its own block, after a block is added above the others (PROGRESS.md
 * decision 643, the fourth audit's figures-outputs 3; decision 154). A new split numbered its blocks afresh from the
 * top, while the first split's numbers were handed out as blocks appeared: the new split showed the first block's
 * output under the added block and the second's under the first, and a run in either split went under the other's
 * neighbour. A split that opened the note afresh, from the tree or Go to file, still numbered them anew.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const printing = (text: string): string => `\`\`\`python\nprint("${text}")\n\`\`\`\n`
const NOTE = `---\nnotebook: true\n---\n\n# Split\n\n${printing('first output')}\n${printing('second output')}`
const ADDED = NOTE.replace('# Split\n\n', `# Split\n\n${printing('new')}\n`)

beforeAll(() => {
  writeVault(vault, { 'Split.md': NOTE, 'Fresh.md': NOTE })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** Each block's output in one split, top to bottom. */
const outputsIn = (pane: 'active' | 'other'): string[] => {
  const which = pane === 'active' ? '[data-active="true"]' : ':not([data-active="true"])'
  const runs = `document.querySelectorAll('.panes__pane${which} .cm-run')`
  return evalIn<string[]>(`[...${runs}].map((run) => (run.querySelector('.cm-run__out')?.innerText ?? '').trim())`)
}
const lineOf = (text: string, line: string): number => text.split('\n').indexOf(line) + 1

describe('outputs in two splits of one note (decision 643)', () => {
  it('shows each output under its own block in a split made after a block was added above', async () => {
    ok(dir, 'call', 'openNote', '"Split.md"', '{"keep":true}')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Split.md')
    ok(dir, 'run', 'run-code-all')
    await until(() => outputsIn('active'), (shown) => shown.join() === 'first output,second output', 30_000)

    fs.writeFileSync(path.join(vault, 'Split.md'), ADDED)
    await until(() => outputsIn('active'), (shown) => shown.length === 3, 10_000)
    ok(dir, 'run', 'split')
    await until(() => (ok(dir, 'state', 'panes').panes as unknown[]).length, (count) => count === 2)

    const expected = ['', 'first output', 'second output']
    expect(await until(() => outputsIn('active'), (shown) => shown.length === 3, 5000)).toEqual(expected)
    expect(outputsIn('other')).toEqual(expected)
  }, 90_000)

  it('puts a block run in the new split under that block in both', async () => {
    ok(dir, 'call', 'openNote', '"Split.md"', JSON.stringify({ keep: true, line: lineOf(ADDED, 'print("new")') }))
    ok(dir, 'run', 'run-code-block')
    const expected = ['new', 'first output', 'second output']
    expect(await until(() => outputsIn('active'), (shown) => shown.includes('new'), 30_000)).toEqual(expected)
    expect(await until(() => outputsIn('other'), (shown) => shown.includes('new'), 3000)).toEqual(expected)
  }, 60_000)

  it('shows each output under its own block in the other split when the note is opened there afresh', async () => {
    type Pane = { tabs: { relPath: string }[] }
    const panes = (): Pane[] => ok(dir, 'state', 'panes').panes as Pane[]
    const here = ok(dir, 'state', 'activePane').activePane as number
    ok(dir, 'call', 'openNote', '"Fresh.md"', JSON.stringify({ keep: true, pane: here }))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Fresh.md')
    ok(dir, 'run', 'run-code-all')
    await until(() => outputsIn('active'), (shown) => shown.join() === 'first output,second output', 30_000)
    fs.writeFileSync(path.join(vault, 'Fresh.md'), ADDED)
    await until(() => outputsIn('active'), (shown) => shown.length === 3, 10_000)

    const other = 1 - here
    expect(panes()[other].tabs.map((tab) => tab.relPath)).not.toContain('Fresh.md')
    ok(dir, 'call', 'openNote', '"Fresh.md"', JSON.stringify({ keep: true, pane: other }))
    await until(() => ok(dir, 'state', 'activePane').activePane as number, (now) => now === other)
    const shown = await until(() => outputsIn('active'), (now) => now.length === 3 && now.some(Boolean), 5000)
    expect(shown).toEqual(['', 'first output', 'second output'])
  }, 90_000)
})
