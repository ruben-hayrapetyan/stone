/**
 * A code span closes only on a run of ticks as long as the one that opened it, wherever Stone reads one
 * (PROGRESS.md decision 244). Rename found code with its own pattern, which ended "`` [[Site]] ` ``" at the lone
 * tick, so it rewrote a link the note shows as code.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Runs/Site.md': '# Site\n',
    'Runs/Index.md': 'Code: `` [[Site]] ` `` and ` [[Site]] ``` `; a link: [[Site]].\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const onDisk = (relPath: string): string => fs.readFileSync(path.join(vault, relPath), 'utf8')

describe('renaming a note linked from code spans (decision 244)', () => {
  it('rewrites the link and leaves the code as written', async () => {
    ok(dir, 'call', 'renameNote', '"Runs/Site.md"', '"Site 2"')
    const text = await until(() => onDisk('Runs/Index.md'), (content) => content.includes('Site 2'), 15_000)
    expect(text).toBe('Code: `` [[Site]] ` `` and ` [[Site]] ``` `; a link: [[Site 2]].\n')
  })
})
