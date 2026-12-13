/**
 * The file tree's count of a note's open tasks leaves out the cancelled ones (PROGRESS.md decision 428). A note with
 * one task to do and one cancelled had a badge of "2 open tasks", while the vault's count below the tree said one.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Chores.md': '# Chores\n\n- [ ] Pay rent\n- [-] Fix the gate\n- [x] Buy milk\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const badge = (): string =>
  ok(dir, 'eval', `document.querySelector('[data-path="Chores.md"] .treerow__tasks')?.getAttribute('aria-label') ?? ''`)
    .value as string

describe("the tree's badge of open tasks (decision 428)", () => {
  it('counts the task to do, not the cancelled or the done one', async () => {
    expect(await until(badge, (label) => label !== '', 15_000)).toBe('1 open task')
  })
})
