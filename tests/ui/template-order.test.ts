/**
 * The templates offered for a new note come as the tree orders names, numbers by their value (PROGRESS.md decision
 * 331). They were compared letter by letter, so `Week 10` came before `Week 2`.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Templates/Week 10.md': '# Week 10\n',
    'Templates/Week 2.md': '# Week 2\n',
    'Templates/Week 1.md': '# Week 1\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const templates = (): string[] =>
  (ok(dir, 'eval', 'window.stone.templates.list()').value as { title: string }[]).map((template) => template.title)

describe('the templates offered for a new note (decision 331)', () => {
  it('come with their numbers in counting order', async () => {
    expect(await until(templates, (titles) => titles.length === 3, 15_000)).toEqual(['Week 1', 'Week 2', 'Week 10'])
  })
})
