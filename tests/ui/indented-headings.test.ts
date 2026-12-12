/**
 * A `#` heading indented by up to three spaces is a heading, as the editor draws it (PROGRESS.md decision 296).
 * The editor drew it heading-sized while the Outline and a contents block left it out, and its line took none of a
 * heading's other dressing.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '```toc\n```\n\n ## One space\n\nText.\n\n   ### Three spaces\n\nMore.\n\n    # Four spaces\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const outline = (): string[] => evalIn("[...document.querySelectorAll('.outline__row')].map((r) => r.innerText)")
const contents = (): string[] => evalIn("[...document.querySelectorAll('.cm-toc__link')].map((r) => r.textContent)")
/** The words of each heading line as drawn, without the handle and fold beside them. */
const headingLines = (): string[] =>
  evalIn(
    "[...document.querySelectorAll('.note .cm-line.tok-line-heading')].map((line) => { const copy = line.cloneNode(true); copy.querySelectorAll('[contenteditable=false]').forEach((w) => w.remove()); return copy.textContent.trim() })"
  )

describe('a heading indented by up to three spaces (decision 296)', () => {
  it('is in the Outline and a contents block, and its line is a heading line; four spaces are code', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Plan.md'))
    ok(dir, 'run', 'outline')
    ok(dir, 'run', 'focus-tree')
    expect(await until(contents, (found) => found.length > 0, 8000)).toEqual(['One space', 'Three spaces'])
    expect(await until(outline, (found) => found.length > 0, 8000)).toEqual(['One space', 'Three spaces'])
    ok(dir, 'run', 'focus-note')
    expect(await until(headingLines, (found) => found.length > 0, 8000)).toEqual(['One space', 'Three spaces'])
  })
})
