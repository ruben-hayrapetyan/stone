/**
 * A note's earlier versions in the Versions panel, kept when it is renamed (PROGRESS.md decision 160): they were
 * filed under a hash of its path, so a rename left them behind and the panel showed none.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Hist/Plan.md': 'one\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const versions = (): number => evalIn<number>(`document.querySelectorAll('.version').length`)
const onDisk = (relPath: string): string => readFileSync(path.join(vault, relPath), 'utf8')

describe('the Versions panel', () => {
  it('lists the versions a note had before it was renamed', async () => {
    ok(dir, 'call', 'openNote', '"Hist/Plan.md"', '{"keep":true}')
    await until(() => ok(dir, 'doc').relPath as string, (relPath) => relPath === 'Hist/Plan.md')
    ok(dir, 'select', '0', '--text', 'two\n')
    await until(() => onDisk('Hist/Plan.md'), (text) => text === 'two\n', 10_000)
    ok(dir, 'run', 'show-versions')
    await until(versions, (count) => count === 1, 10_000)
    ok(dir, 'call', 'renameNote', '"Hist/Plan.md"', '"Roadmap"')
    await until(() => ok(dir, 'doc').relPath as string, (relPath) => relPath === 'Hist/Roadmap.md', 10_000)
    await until(versions, (count) => count === 1, 10_000)
  })
})
