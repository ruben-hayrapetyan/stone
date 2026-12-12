/**
 * Frontmatter tags written with spaces between them are each a tag (PROGRESS.md decision 328). `tags: work home` was
 * the one tag "work home", and renaming #work passed it by.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Errands.md': '---\ntags: work home\n---\n# Errands\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const tags = (): string[] => (ok(dir, 'eval', 'window.stone.vault.tags()').value as { tag: string }[]).map((t) => t.tag).sort()

describe('frontmatter tags parted by a space (decision 328)', () => {
  it('are each a tag, and renaming one renames it alone', async () => {
    expect(await until(tags, (found) => found.length > 0, 15_000)).toEqual(['home', 'work'])
    ok(dir, 'eval', "window.stone.vault.renameTag('work', 'job')")
    const text = await until(() => fs.readFileSync(path.join(vault, 'Errands.md'), 'utf8'), (now) => !now.includes('work'), 5000)
    expect(text).toBe('---\ntags: job home\n---\n# Errands\n')
  })
})
