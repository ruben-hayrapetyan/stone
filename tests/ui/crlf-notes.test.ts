/**
 * A note written with Windows line endings has its tasks in Stone's task views, and nothing from its code blocks in
 * Problems or its outline (PROGRESS.md decision 271). The index read the file as it was, so a line ending in `\r`
 * matched no task and opened no code block.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = ['# Plan', '', '- [ ] Ship it', '', '```js', '# not a heading', 'see [[Missing]]', '```', '', '## Risks', ''].join('\r\n')

beforeAll(() => {
  writeVault(vault, { 'Plan.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a note with Windows line endings (decision 271)', () => {
  it('has its task among the tasks', async () => {
    const tasks = await until(
      () => evalIn<{ text: string; relPath: string }[]>("window.stone.tasks.all().then((all) => all.map((t) => ({ text: t.text, relPath: t.relPath })))"),
      (all) => all.length > 0,
      5000
    )
    expect(tasks).toEqual([{ text: 'Ship it', relPath: 'Plan.md' }])
  })

  it('has no problem from a link in its code block, and only its own headings', async () => {
    const problems = evalIn<{ relPath: string }[]>('window.stone.notes.problems([])')
    expect(problems.map((found) => found.relPath)).not.toContain('Plan.md')
    const headings = evalIn<string[]>("window.stone.notes.get('Plan.md').then((note) => note.headings.map((h) => h.text))")
    expect(headings).toEqual(['Plan', 'Risks'])
  })
})
