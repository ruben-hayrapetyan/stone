/**
 * A text file deleted outside Stone while it is open is not made again by typing in it (PROGRESS.md decision 458).
 * Deleted by a sync or in Finder, the file was written back by the next keystroke, undoing the deletion. The change
 * is now refused, saying why. A note, and since decision 455 a canvas, were already held back this way.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { KEYS, ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const file = path.join(vault, 'tool.py')

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n', 'tool.py': 'x = 1\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const shown = (): string =>
  ok(dir, 'eval', "document.querySelector('.text-file .cm-content')?.innerText ?? ''").value as string
const toasts = (): string[] => (ok(dir, 'state', 'toasts').toasts as Array<{ message: string }>).map((t) => t.message)

describe('an open text file deleted outside Stone (decision 458)', () => {
  it('is not made again by typing, and the typing says why it was not saved', async () => {
    ok(dir, 'call', 'openDocument', JSON.stringify(file))
    await until(shown, (text) => text.includes('x = 1'))
    fs.rmSync(file)
    await new Promise((resolve) => setTimeout(resolve, 1500))
    ok(dir, 'click', 'css=.text-file .cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', 'y = 2')
    await until(toasts, (messages) => messages.some((message) => message.includes('is no longer on disk')), 4000)
    expect(fs.existsSync(file)).toBe(false)
  })
})
