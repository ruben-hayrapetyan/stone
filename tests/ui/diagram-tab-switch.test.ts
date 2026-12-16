/**
 * A Java block's figure is written into its note though another note was opened in its pane while it was drawn
 * (PROGRESS.md decision 690, the fourth audit's figures-outputs 21). The figure was dropped, and back on the note the
 * bar said "Drawn, but the note had closed. Press Diagram again.", though the note was open in its tab all along.
 * Real Java.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const hasJava = spawnSync('sh', ['-c', 'command -v java']).status === 0
const { dir, vault } = newSession()
const JAVA = '# Java\n\n```java\nint[] marks = {1, 2};\n```\n\nEnd.\n'

beforeAll(() => {
  if (!hasJava) return
  writeVault(vault, { 'Java.md': JAVA, 'Other.md': '# Other\n' })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
  ok(dir, 'call', 'openNote', '"Java.md"', JSON.stringify({ keep: true }))
}, 120_000)

afterAll(() => {
  if (hasJava) ctl(dir, 'quit')
})

describe.skipIf(!hasJava)('Diagram with another note opened in its pane (decision 690)', () => {
  it('writes the figure into its note all the same', async () => {
    ok(dir, 'run', 'focus-note')
    ok(dir, 'press', 'Mod+End')
    const press = `[...document.querySelectorAll('.cm-run__act')].find((b) => b.textContent === 'Diagram').click()`
    ok(dir, 'eval', `${press}; true`)
    ok(dir, 'call', 'openNote', '"Other.md"')
    const onDisk = (): string => fs.readFileSync(path.join(vault, 'Java.md'), 'utf8')
    expect(await until(onDisk, (text) => text.includes('```boxes'), 60_000).catch(onDisk)).toContain(
      '```boxes\n# drawn from the Java block above\n'
    )
    ok(dir, 'call', 'openNote', '"Java.md"')
    const bar = (): string =>
      ok(dir, 'eval', `document.querySelector('.cm-run__status')?.textContent ?? ''`).value as string
    expect(bar()).not.toContain('had closed')
  }, 90_000)
})
