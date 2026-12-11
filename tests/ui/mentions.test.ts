/**
 * Linking an unlinked mention from the Links panel (PROGRESS.md decision 183).
 * Mentions were found by a note's file name, heading or alias, but Link looked
 * only for the heading, so a note headed "# Two" could not link a mention of
 * "Second", its file. And Link rewrote the line from the 200 characters the
 * panel shows, trimmed, so the rest of a long line and its indent were lost.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const LONG_TAIL = ' word'.repeat(50) + ' end.'

beforeAll(() => {
  writeVault(vault, {
    'Second.md': '# Two\n',
    'Short.md': 'See Second for the rest.\n',
    'Long.md': `- top\n  - about Two${LONG_TAIL}\n`
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const onDisk = (relPath: string) => (): string => fs.readFileSync(path.join(vault, relPath), 'utf8')
const mentionRows = (): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll('.panelrow--split .panelrow__sub')].map((sub) => sub.textContent)`).value as string[]

async function showLinksOf(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
  ok(dir, 'run', 'show-links')
}

/** Clicks the Link button on the mention whose line starts so, where it is on screen. */
async function linkMention(startsWith: string): Promise<void> {
  await until(mentionRows, (rows) => rows.some((row) => row.startsWith(startsWith)), 10_000)
  const [x, y] = ok(dir, 'eval', `(() => {
    const row = [...document.querySelectorAll('.panelrow--split')].find((r) => r.querySelector('.panelrow__sub').textContent.startsWith(${JSON.stringify(startsWith)}))
    const box = row.querySelector('.btn').getBoundingClientRect()
    return [box.x + box.width / 2, box.y + box.height / 2]
  })()`).value as [number, number]
  ok(dir, 'click', `${Math.round(x)},${Math.round(y)}`)
}

describe('linking an unlinked mention', () => {
  it('links a mention of the note’s file name when its heading says something else (decision 183)', async () => {
    await showLinksOf('Second.md')
    await linkMention('See Second')
    await until(onDisk('Short.md'), (text) => text === 'See [[Second]] for the rest.\n', 10_000)
  })

  it('keeps the whole of a long line, and its indent, when linking a mention in it (decision 183)', async () => {
    await linkMention('- about Two')
    await until(onDisk('Long.md'), (text) => text.includes('[[Two]]'), 10_000)
    expect(onDisk('Long.md')()).toBe(`- top\n  - about [[Two]]${LONG_TAIL}\n`)
  })
})
