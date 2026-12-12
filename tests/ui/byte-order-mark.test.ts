/**
 * A note that starts with a byte-order mark, as older Windows Notepad and some exporters write, reads as any other
 * (PROGRESS.md decision 284). The mark reached the editor as an invisible first character, so a heading on the
 * first line was not one: it showed its `#`, drawn as a paragraph.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const MARK = '\uFEFF'

beforeAll(() => {
  writeVault(vault, { 'Steps.md': `${MARK}## Steps\r\n\r\nSome text.\r\n` })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Steps.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a note that starts with a byte-order mark (decision 284)', () => {
  it('draws its first line as the heading it is', async () => {
    const heading = await until(() => evalIn<string>("document.querySelector('.cm-content .tok-h2')?.textContent ?? ''"), (text) => text !== '', 5000)
    expect(heading.replace(/^#+ /, '')).toBe('Steps')
  })

  it('keeps its mark and its line endings when saved', async () => {
    ok(dir, 'run', 'focus-note')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', 'More.')
    const onDisk = (): string => fs.readFileSync(path.join(vault, 'Steps.md'), 'utf8')
    expect(await until(onDisk, (text) => text.includes('More.'), 5000)).toBe(`${MARK}## Steps\r\n\r\nSome text.\r\nMore.`)
  })
})
