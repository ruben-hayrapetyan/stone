/**
 * A block added above another on disk leaves each block's output where it was (third audit, files-search 10;
 * decision 154). The change from disk was taken in after the first block's opening line, as `print("` was common to
 * both, so that line kept its place: the new block showed the first block's output, and the blocks below showed
 * the outputs of the ones above them.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTE = '---\nnotebook: true\n---\n\n# Python\n\n```python\nprint("hello")\n```\n\n```python\nprint(41)\n```\n'

beforeAll(() => {
  writeVault(vault, { 'Python.md': NOTE })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** Each block's output, top to bottom, for the blocks that have a run bar. */
const outputs = (): string[] => {
  const runs = "document.querySelectorAll('.panes__pane[data-active=\"true\"] .cm-run')"
  return evalIn<string[]>(`[...${runs}].map((run) => (run.querySelector('.cm-run__out')?.innerText ?? '').trim())`)
}

async function runAt(line: number): Promise<void> {
  ok(dir, 'call', 'openNote', '"Python.md"', JSON.stringify({ keep: true, line }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Python.md')
  ok(dir, 'run', 'run-code-block')
}

describe('a block added above the others on disk (third audit, files-search 10)', () => {
  it('starts with no output, and each block below keeps its own', async () => {
    await runAt(7)
    await until(outputs, (shown) => shown.includes('hello'), 30_000)
    await runAt(11)
    await until(outputs, (shown) => shown.includes('41'), 30_000)
    const inserted = NOTE.replace('# Python\n', '# Python\n\n```python\nprint("inserted outside")\n```\n')
    fs.writeFileSync(path.join(vault, 'Python.md'), inserted)
    await until(() => ok(dir, 'doc').content as string, (text) => text.includes('inserted outside'), 10_000)
    const shown = await until(outputs, (now) => now.length === 3, 5000).catch(outputs)
    expect(shown.filter(Boolean)).toEqual(['hello', '41'])
    expect(shown.at(-2)).toBe('hello')
    expect(shown.at(-1)).toBe('41')
  }, 90_000)
})
