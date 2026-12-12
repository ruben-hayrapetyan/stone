/**
 * The selection toolbar's Clear formatting leaves a name's own underscores and code's own stars (PROGRESS.md
 * decision 243). It took off any pair of `*` or `_`, inside code too, so "my_var_name" became "myvarname" and
 * "`a*b*c`" became "abc".
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTE = '# Clear\n\nSet my_var_name to `a*b*c` and **bold**.\n'
const LINE = 'Set my_var_name to `a*b*c` and **bold**.'

beforeAll(() => {
  writeVault(vault, { 'Clear.md': NOTE })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Clear.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const BUTTON = '.seltoolbar__btn[aria-label="Clear formatting"]'

describe('Clear formatting (decision 243)', () => {
  it('takes off the marks and leaves the words’ own symbols', async () => {
    ok(dir, 'run', 'focus-note')
    const start = NOTE.indexOf(LINE)
    ok(dir, 'select', String(start), String(start + LINE.length))
    await until(() => ok(dir, 'eval', `!document.querySelector('${BUTTON}')?.closest('.seltoolbar')?.hidden`).value as boolean, (shown) => shown)
    ok(dir, 'click', `css=${BUTTON}`)
    const text = await until(() => ok(dir, 'doc', 'Clear.md').content as string, (content) => !content.includes('**'), 10_000)
    expect(text).toBe('# Clear\n\nSet my_var_name to a*b*c and bold.\n')
  })
})
