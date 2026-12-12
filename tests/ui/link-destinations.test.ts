/**
 * A markdown link with its path in angle brackets, `[plan](<My Plan.md>)`, or with a title is a link everywhere
 * (PROGRESS.md decision 291). Following it opened the note, but the note listed no backlink from it, and renaming
 * the note left the link on the old name.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'My Plan.md': '# My Plan\n\nGoals.\n',
    'Links.md': '# Links\n\nSee [the plan](<My Plan.md>) and [again](My%20Plan.md "The plan").\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a markdown link in angle brackets or with a title (decision 291)', () => {
  it('counts as a backlink of its note', async () => {
    const backlinks = await until(
      () => evalIn<{ relPath: string }[]>("window.stone.notes.backlinks('My Plan.md')"),
      (found) => found.length > 0,
      8000
    )
    expect(backlinks.map((note) => note.relPath)).toEqual(['Links.md'])
  })

  it('follows its note when the note is renamed, in the form it was written', async () => {
    evalIn("window.stone.notes.rename('My Plan.md', 'Our Plan')")
    const content = await until(
      () => evalIn<string>("window.stone.notes.get('Links.md').then((note) => note?.content ?? '')"),
      (text) => !text.includes('My Plan'),
      8000
    )
    expect(content).toBe('# Links\n\nSee [the plan](<Our Plan.md>) and [again](Our%20Plan.md "The plan").\n')
  })
})
