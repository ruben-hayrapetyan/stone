/**
 * The Code panel's "Other blocks" pairs each block with its own closing mark (PROGRESS.md decision 248). It paired
 * fence lines in order, so a ```stone example shown inside a ~~~ block was listed as a query, and a ~~~ line inside
 * a query lost the diagram after it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = '# Blocks\n\n~~~md\nsee:\n```\n```stone\nfrom: x\n```\n~~~\n\n```stone\nfrom: Notes\n~~~\n```\n\n```mermaid\ngraph TD\n```\n'

beforeAll(() => {
  writeVault(vault, { 'Blocks.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Blocks.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const listed = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.sym')].filter((row) => row.querySelector('.sym__kind')?.dataset.kind === 'type').map((row) => row.querySelector('.sym__name').textContent + ' ' + row.querySelector('.sym__detail').textContent)`)
    .value as string[]

describe('the Code panel’s other blocks (decision 248)', () => {
  it('lists each block that is not code, closed by its own mark', async () => {
    ok(dir, 'call', 'setSidePanel', '"code"')
    expect(await until(listed, (found) => found.length > 0, 15_000)).toEqual(['stone line 11', 'mermaid line 16'])
  })
})
