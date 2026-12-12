/**
 * A time typed into the Properties panel stays a time (PROGRESS.md decision 266). The panel wrote `start: 12:30`
 * unquoted, which YAML reads as a number in base 60: the index held 750, and Problems flagged the line the panel
 * had just written.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Meeting.md': '---\nstart: soon\n---\n\n# Meeting\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const onDisk = (): string => fs.readFileSync(path.join(vault, 'Meeting.md'), 'utf8')

describe('a time typed into the Properties panel (decision 266)', () => {
  it('is written quoted, and the index reads it as the time typed', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Meeting.md'), '{"keep":true}')
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Meeting.md')
    if (!evalIn<boolean>(`document.querySelector('.props') !== null`)) ok(dir, 'run', 'properties')
    await until(() => evalIn<boolean>(`document.querySelector('#prop-start') !== null`), Boolean)
    ok(dir, 'click', 'css=#prop-start')
    await until(() => evalIn<string>(`document.activeElement?.id ?? ''`), (id) => id === 'prop-start')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', '12:30')
    await until(onDisk, (text) => !text.includes('soon'))
    expect(onDisk()).toContain("start: '12:30'\n")
    const start = await until(
      () => ok(dir, 'eval', "window.stone.notes.get('Meeting.md').then((note) => note?.frontmatter.start)").value,
      (value) => value !== 'soon'
    )
    expect(start).toBe('12:30')
  })
})
