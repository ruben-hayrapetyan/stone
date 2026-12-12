/**
 * A note that begins with a block drawn in its place (a table, a contents block, math) is drawn whole while focus is
 * elsewhere (PROGRESS.md decision 297). The editor skipped everything in the markdown tree that began on a block's
 * line, and the tree's root begins on line 1, so the whole note below showed its `**` and `##` until it was clicked.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const BODY = 'Intro **strong**.\n\n## Plain\n\nText.\n'

beforeAll(() => {
  writeVault(vault, {
    'Table.md': '| a | b |\n|---|---|\n| 1 | 2 |\n\n' + BODY,
    'Contents.md': '```toc\n```\n\n' + BODY,
    'Both ends.md': '$$\nx^2\n$$\n\n' + BODY + '\n```math\ny\n```\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The text of each line the editor draws, without the widgets beside or over it. */
const shownLines = (): string[] =>
  ok(
    dir,
    'eval',
    "[...document.querySelectorAll('.note .cm-line')].map((line) => { const copy = line.cloneNode(true); copy.querySelectorAll('[contenteditable=false]').forEach((w) => w.remove()); return copy.textContent }).filter(Boolean)"
  ).value as string[]

describe('a note that begins with a block drawn in its place (decision 297)', () => {
  for (const name of ['Table', 'Contents', 'Both ends']) {
    it(`is drawn whole with focus elsewhere: ${name}`, async () => {
      ok(dir, 'call', 'openNote', JSON.stringify(`${name}.md`))
      ok(dir, 'run', 'focus-tree')
      await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === `${name}.md`)
      expect(await until(shownLines, (lines) => lines.includes('Plain'), 5000)).toEqual(['Intro strong.', 'Plain', 'Text.'])
    })
  }
})
