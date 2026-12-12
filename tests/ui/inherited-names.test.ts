/**
 * A word every JavaScript object answers to, `constructor` or `__proto__`, is read as any other word (PROGRESS.md
 * decision 233). Opening a note with a code fence named `constructor` blanked the whole window: the editor looked the
 * name up in plain tables, found an inherited function, and threw while building the note's state.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = [
  '# Inherited',
  '',
  '```constructor',
  'x = 1',
  '```',
  '',
  '```__proto__',
  'y = 2',
  '```',
  '',
  '> [!constructor] Odd callout',
  '> inside',
  '',
  'The end.',
  ''
].join('\n')

beforeAll(() => {
  writeVault(vault, { 'Inherited.md': NOTE, 'Other.md': '# Other\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Other.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a fence named like an object’s own members (decision 233)', () => {
  it('opens as a code block, and the app stays up', async () => {
    ctl(dir, 'call', 'openNote', JSON.stringify('Inherited.md'))
    const text = await until(
      () => ok(dir, 'eval', `document.querySelector('.note[data-focused="true"] .cm-content')?.textContent ?? ''`).value as string,
      (content) => content.includes('The end.')
    )
    expect(text).toContain('x = 1')
    expect(ok(dir, 'eval', `document.getElementById('root')?.children.length ?? 0`).value).toBeGreaterThan(0)
  })
})
