/**
 * A link in a table, written `[[Plan\|the plan]]` so its pipe does not end the cell, reaches Plan everywhere
 * (PROGRESS.md decision 262). The table showed it as a link to Plan, but the index took the note's name with the
 * backslash: Problems said there was no note "Plan\", Plan's backlinks left the table out, and renaming Plan left
 * the link behind.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const LINKED = '# Linked\n\n| Note | Why |\n| --- | --- |\n| x | see [[Aims\\|the aims]] |\n| y | [aims](Aims.md) |\n'

beforeAll(() => {
  writeVault(vault, {
    'Plan.md': '# Plan\n\nGoals.\n',
    'Table.md': '# Table\n\n| Note | Why |\n| --- | --- |\n| [[Plan\\|the plan]] | goals |\n',
    'Aims.md': '# Aims\n\nThe aims.\n',
    'Linked.md': LINKED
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

describe('a link in a table cell (third audit, editor 7)', () => {
  const link = '.note[data-focused="true"] .cm-table__cell [data-wikilink="Aims"]'
  const card = (): string => ok(dir, 'eval', "document.querySelector('.hovercard')?.innerText ?? ''").value as string
  const active = (): string => ok(dir, 'doc').relPath as string

  it('shows its note’s card on a hover, and is followed on a click, as a link anywhere else', async () => {
    ok(dir, 'call', 'openNote', '"Linked.md"')
    await until(() => ok(dir, 'eval', `Boolean(document.querySelector('${link}'))`).value as boolean, Boolean)
    ok(dir, 'hover', `css=${link}`)
    expect(await until(card, (text) => text.includes('The aims.'), 5000).catch(card)).toContain('The aims.')
    ok(dir, 'click', `css=${link}`)
    expect(await until(active, (rel) => rel === 'Aims.md', 5000).catch(active)).toBe('Aims.md')
    const kept = await evalIn<string>("window.stone.notes.get('Linked.md').then((note) => note?.content ?? '')")
    expect(kept).toBe(LINKED)
  }, 60_000)

  it('follows a markdown link to a note on a click', async () => {
    ok(dir, 'call', 'openNote', '"Linked.md"')
    const markdown = '.note[data-focused="true"] .cm-table__cell [data-href="Aims.md"]'
    await until(() => ok(dir, 'eval', `Boolean(document.querySelector('${markdown}'))`).value as boolean, Boolean)
    ok(dir, 'click', `css=${markdown}`)
    expect(await until(active, (rel) => rel === 'Aims.md', 5000).catch(active)).toBe('Aims.md')
  }, 60_000)
})
