/**
 * An empty entry in a note's aliases is no alias (PROGRESS.md decision 329). It was the alias "null", so `[[null]]`
 * opened the note.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '---\naliases:\n  - Plan B\n  -\n---\n# Plan\n',
    'Code.md': '# Code\n\nIt returns null when the list is empty.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const resolve = (name: string): string | null =>
  (ok(dir, 'eval', `window.stone.notes.resolveLink(${JSON.stringify(name)})`).value as { relPath: string } | null)?.relPath ?? null

describe('a note whose aliases hold an empty entry (decision 329)', () => {
  it('answers to its alias and not to "null"', async () => {
    expect(await until(() => resolve('Plan B'), (found) => found !== null, 15_000)).toBe('Plan.md')
    expect(resolve('null')).toBeNull()
  })
})
