/**
 * A code block written in under a list item runs without the item's indent (PROGRESS.md decision 646, the fourth
 * audit's figures-outputs 9). Its lines were run whole, indent and all, so Python failed with "unexpected indent";
 * CommonMark, and the HTML export, take the indent off.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTE = '# Nested\n\n- A step in a list:\n\n  ```python\n  for word in ["in", "a list"]:\n      print(word)\n  ```\n'

beforeAll(() => {
  writeVault(vault, { 'Nested.md': NOTE })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const output = (): string =>
  ok(dir, 'eval', "document.querySelector('.cm-run .cm-run__out')?.innerText.trim() ?? ''").value as string

describe('a block in a list item (decision 646)', () => {
  it('runs as the code it holds, without the item’s indent', async () => {
    const line = NOTE.split('\n').indexOf('      print(word)') + 1
    ok(dir, 'call', 'openNote', '"Nested.md"', JSON.stringify({ keep: true, line }))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Nested.md')
    ok(dir, 'run', 'run-code-block')
    expect(await until(output, (text) => text.length > 0, 30_000)).toBe('in\na list')
  }, 60_000)
})
