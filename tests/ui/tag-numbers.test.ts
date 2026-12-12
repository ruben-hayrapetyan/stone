/**
 * A number after `#` is no tag (PROGRESS.md decision 364, answering the open question). "Fixed in #123" added `123`
 * to the tag list and coloured it as a tag; Obsidian asks a tag for a character that is not a digit.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const bugs = '# Bugs\n\nFixed in #123 for #home, filed under #2024.\n\n- [ ] reply on #45 #work\n'
  writeVault(vault, { 'Bugs.md': bugs })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Bugs.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a number after # (decision 364)', () => {
  it('is no tag in the tag list, in the editor or in a task', async () => {
    const listed = await until(
      () => evalIn<{ tag: string }[]>('window.stone.vault.tags()').map((entry) => entry.tag),
      (tags) => tags.length > 0
    )
    expect([...listed].sort()).toEqual(['home', 'work'])
    const marked = await until(
      () => evalIn<string[]>("[...document.querySelectorAll('.cm-content .tok-tag')].map((tag) => tag.dataset.tag)"),
      (tags) => tags.length > 0
    )
    expect(marked).toEqual(['home', 'work'])
    const tasks = await until(
      () => evalIn<{ text: string; tags: string[] }[]>('window.stone.tasks.all()'),
      (all) => all.length > 0
    )
    expect(tasks.map((task) => [task.text, task.tags])).toEqual([['reply on #45', ['work']]])
  })
})
