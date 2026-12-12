/**
 * A name too long for a file in its alphabet is refused in the box, saying why (PROGRESS.md decision 281). The box
 * took any name of 120 characters, but a disk holds 255 bytes, and a Chinese character takes three: on Linux the note
 * was never written, and a Mac wrote a name Linux cannot hold.
 */
import fs from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const promptText = (): string => evalIn("document.querySelector('.modal--prompt')?.innerText ?? ''")
const promptOpen = (): boolean => evalIn("document.querySelector('.modal--prompt') !== null")

describe('a long Chinese name for a new note (decision 281)', () => {
  it('is refused in the box, saying why, and nothing is written', async () => {
    const before = fs.readdirSync(vault).sort()
    ok(dir, 'run', 'new-note')
    await until(promptText, (shown) => shown.includes('New note'))
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', '这是一个很长的标题'.repeat(9))
    ok(dir, 'press', 'Enter')
    await until(promptText, (shown) => shown.includes('too long for a file'))
    ok(dir, 'press', 'Escape')
    await until(promptOpen, (open) => !open)
    expect(fs.readdirSync(vault).sort()).toEqual(before)
  })
})
