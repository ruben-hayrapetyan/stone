/**
 * A Notion page's properties come in as Notion had them (PROGRESS.md decision 345). `Owner: @ann` broke the
 * frontmatter, so the page lost every property; and the tags `Big idea, Work` came in as Big, idea and Work.
 */
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'export')
const PLAN = 'Plan 0123456789abcdef0123456789abcdef'

beforeAll(() => {
  writeVault(exported, {
    [`${PLAN}.md`]: '# Plan\n\nTags: Big idea, Work\nOwner: @ann\nPath: C:\\new: x\n\nThe body.\n'
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Indexed {
  frontmatter: Record<string, unknown>
  tags: string[]
}

describe('a Notion page’s properties (decision 345)', () => {
  it('come in as Notion had them', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const note = (): Indexed | null => ok(dir, 'eval', "window.stone.notes.get('Imported/Plan.md')").value as Indexed
    const found = await until(note, (indexed) => indexed !== null, 15_000)
    expect(found?.frontmatter).toEqual({ tags: ['Big-idea', 'Work'], owner: '@ann', path: 'C:\\new: x' })
    expect([...(found?.tags ?? [])].sort()).toEqual(['Big-idea', 'Work'])
  })
})
