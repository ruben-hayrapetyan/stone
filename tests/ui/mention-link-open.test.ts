/**
 * Linking a mention from the backlinks panel makes no conflict copy when the mentioning note is open (PROGRESS.md
 * decision 468). The line was written on disk and in the open text both, so the text's own save found the file changed
 * and took Stone's own change for one made outside: a copy of the note, and an error saying something else changed it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const LINK = '[data-tip="Turn this mention into a link"]'

beforeAll(() => {
  writeVault(vault, {
    'Zephyr.md': '# Zephyr\n\nThe target.\n',
    'Yonder.md': '# Yonder\n\nAnother target.\n',
    'Opened.md': '# Opened\n\nSee Zephyr here.\n',
    'Closed.md': '# Closed\n\nSee Yonder here.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const read = (name: string): string => fs.readFileSync(path.join(vault, name), 'utf8')
const conflicts = (note: string): string[] =>
  fs.readdirSync(vault).filter((name) => name.startsWith(`${note} (conflict`))
const toasts = (): string => JSON.stringify(ok(dir, 'state', 'toasts'))

async function linkTheMentionOf(target: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(target))
  ok(dir, 'call', 'setSidePanel', '"backlinks"')
  await until(() => ok(dir, 'eval', `document.querySelectorAll('${LINK}').length`).value, (n) => n === 1)
  ok(dir, 'click', `css=${LINK}`)
}

describe('a mention linked from the backlinks panel (decision 468)', () => {
  it('in a note open in a tab is linked, with no conflict copy and no error', async () => {
    ok(dir, 'call', 'openNote', '"Opened.md"')
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === 'Opened.md')
    await linkTheMentionOf('Zephyr.md')
    await until(() => read('Opened.md'), (text) => text.includes('See [[Zephyr]] here.'), 8000)
    await until(toasts, (text) => text.includes('Linked.'))
    ok(dir, 'eval', 'new Promise((done) => setTimeout(done, 1500))')
    expect(conflicts('Opened')).toEqual([])
    expect(toasts()).not.toContain('changed outside Stone')
  })

  it('in a note not open is linked on disk', async () => {
    await linkTheMentionOf('Yonder.md')
    await until(() => read('Closed.md'), (text) => text.includes('See [[Yonder]] here.'), 8000)
    expect(conflicts('Closed')).toEqual([])
  })
})
