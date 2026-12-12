/**
 * A link in a table, written `[[Plan\|the plan]]` so its pipe does not end the cell, reaches Plan everywhere
 * (PROGRESS.md decision 262). The table showed it as a link to Plan, but the index took the note's name with the
 * backslash: Problems said there was no note "Plan\", Plan's backlinks left the table out, and renaming Plan left
 * the link behind.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '# Plan\n\nGoals.\n',
    'Table.md': '# Table\n\n| Note | Why |\n| --- | --- |\n| [[Plan\\|the plan]] | goals |\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): Promise<T> => Promise.resolve(ok(dir, 'eval', js).value as T)

describe('a link in a table with an escaped pipe (decision 262)', () => {
  it('is no problem, and counts as a backlink of its note', async () => {
    const problems = await evalIn<{ relPath: string }[]>('window.stone.notes.problems([])')
    expect(problems.map((found) => found.relPath)).not.toContain('Table.md')
    const backlinks = await evalIn<{ relPath: string }[]>("window.stone.notes.backlinks('Plan.md')")
    expect(backlinks.map((note) => note.relPath)).toEqual(['Table.md'])
  })

  it('follows its note when the note is renamed, keeping the escape', async () => {
    await evalIn("window.stone.notes.rename('Plan.md', 'Goals')")
    const table = await until(
      () => ok(dir, 'eval', "window.stone.notes.get('Table.md').then((note) => note?.content ?? '')").value as string,
      (content) => !content.includes('[[Plan')
    )
    expect(table).toContain('| [[Goals\\|the plan]] | goals |')
  })
})
