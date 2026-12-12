/**
 * A note's comments stay in its Comments panel when the note is renamed (PROGRESS.md decision 268). They were kept
 * under the note's old path, so the panel of the renamed note said "0 open comments".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Plan.md': '# Plan\n\nShip it by June.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const panelText = (): string =>
  ok(dir, 'eval', "document.querySelector('.panel__section.eyebrow')?.parentElement?.innerText ?? ''").value as string

describe('a commented note, renamed (decision 268)', () => {
  it('keeps its comments in the panel', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Plan.md'), '{"keep":true}')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Plan.md')
    ok(dir, 'run', 'show-comments')
    ok(dir, 'call', 'addComment', JSON.stringify('Ship it by June.'), JSON.stringify('Which June?'))
    await until(panelText, (text) => text.includes('Which June?'))

    ok(dir, 'call', 'renameNote', JSON.stringify('Plan.md'), JSON.stringify('Roadmap'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Roadmap.md')
    expect(await until(panelText, (text) => text.includes('Which June?'), 5000)).toContain('1 open comment')
  })
})
