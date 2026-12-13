/**
 * `#Home` and `#home` are one tag (PROGRESS.md decision 489). The tag list counted them apart, `home · 2` and
 * `Home · 1`, and renaming `home` left `#Home` as it was.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'A.md': '# A\n\n#Home\n',
    'B.md': '# B\n\n#home\n',
    'C.md': '---\ntags: [home]\n---\n# C\n',
    'D.md': '# D\n\n#homework\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

type Tags = { tag: string; count: number }[]

describe('tags that differ only in case (decision 489)', () => {
  it('are listed once, under the spelling most notes use', async () => {
    const tags = await until(
      () => ok(dir, 'eval', 'window.stone.vault.tags()').value as Tags,
      (list) => list.length > 0
    )
    expect(tags).toEqual([
      { tag: 'home', count: 3 },
      { tag: 'homework', count: 1 }
    ])
  })

  it('are renamed together', () => {
    const result = ok(dir, 'eval', "window.stone.vault.renameTag('home', 'house')").value as { notes: number }
    expect(result.notes).toBe(3)
    const read = (name: string): string => fs.readFileSync(path.join(vault, name), 'utf8')
    expect(['A.md', 'B.md', 'C.md', 'D.md'].map(read)).toEqual([
      '# A\n\n#house\n',
      '# B\n\n#house\n',
      '---\ntags: [house]\n---\n# C\n',
      '# D\n\n#homework\n'
    ])
  })
})
