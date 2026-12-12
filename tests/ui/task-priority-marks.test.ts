/**
 * A priority set on an Obsidian Tasks line through Stone's task calls replaces the line's mark (PROGRESS.md decision
 * 309). It added `!low` beside the old `⏫`.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Bills.md': '# Bills\n\n- [ ] Pay the rent ⏫ 📅 2026-01-01\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('setting a task’s priority on an Obsidian Tasks line (decision 309)', () => {
  it('replaces the line’s mark with the level’s', async () => {
    await until(() => ok(dir, 'state').notes as number, (count) => count > 0)
    ok(dir, 'eval', "window.stone.tasks.setPriority('Bills.md', 2, 'low')")
    const read = (): string => fs.readFileSync(path.join(vault, 'Bills.md'), 'utf8')
    const content = await until(read, (text) => !text.includes('⏫'))
    expect(content.split('\n')[2]).toBe('- [ ] Pay the rent 🔽 📅 2026-01-01')
  })
})
