/**
 * What is typed in a table cell not yet left is kept when Stone quits (third audit, editor 1). The cell wrote what was
 * typed only when it lost focus, and quitting takes none from it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const FIRST_CELL = '.note[data-focused="true"] [data-row="1"][data-col="0"]'

beforeAll(() => {
  writeVault(vault, { 'Quit.md': 'Above.\n\n| Name | Qty |\n| --- | --- |\n| Apples | 3 |\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('typing in a table cell not yet left (third audit, editor 1)', () => {
  it('is kept when Stone quits', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Quit.md'))
    await until(() => evalIn<boolean>(`Boolean(document.querySelector('${FIRST_CELL}'))`), Boolean)
    ok(dir, 'click', `css=${FIRST_CELL}`)
    await until(() => evalIn<string | undefined>('document.activeElement.dataset.row'), (row) => row === '1')
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' typed')
    ctl(dir, 'quit')
    expect(fs.readFileSync(path.join(vault, 'Quit.md'), 'utf8')).toContain('Apples typed')
  })
})
