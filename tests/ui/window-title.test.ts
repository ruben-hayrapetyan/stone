/**
 * A window is titled with its note and vault, so two windows read apart in the Window menu, Mission Control and ⌘`
 * (PROGRESS.md decision 667, the fourth audit's tabs-windows 14). Every window was titled "Stone".
 */
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const title = (): string => ok(dir, 'eval', 'document.title').value as string

beforeAll(() => {
  writeVault(vault, { 'Plans.md': '# Plans\n', 'Docs/Ideas.md': '# Ideas\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a window’s title (decision 667)', () => {
  it('names the note in front and the vault, and follows the note', async () => {
    const name = path.basename(vault)
    ok(dir, 'call', 'openNote', '"Plans.md"')
    expect(await until(title, (text) => text === `Plans — ${name}`).catch(title)).toBe(`Plans — ${name}`)
    ok(dir, 'call', 'openNote', '"Docs/Ideas.md"')
    expect(await until(title, (text) => text === `Ideas — ${name}`).catch(title)).toBe(`Ideas — ${name}`)
  })

  it('names the vault alone in a view with no note', async () => {
    ok(dir, 'run', 'view-views')
    const name = path.basename(vault)
    expect(await until(title, (text) => text === name).catch(title)).toBe(name)
  })
})
