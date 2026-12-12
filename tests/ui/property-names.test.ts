/**
 * The Properties panel lists a property whose name has a space or an accent, and changes it (PROGRESS.md decision
 * 313). `due date` was never listed.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Plan.md': '---\ndue date: soon\nCafé: open\n---\n\n# Plan\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const onDisk = (): string => fs.readFileSync(path.join(vault, 'Plan.md'), 'utf8')

describe('a property named with a space or an accent (decision 313)', () => {
  it('is listed in the Properties panel, and changed there', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Plan.md'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Plan.md')
    if (!evalIn<boolean>(`document.querySelector('.props') !== null`)) ok(dir, 'run', 'properties')
    await until(() => evalIn<boolean>(`document.querySelector('.props') !== null`), Boolean)
    const keys = evalIn<string[]>(`[...document.querySelectorAll('.props__key')].map((k) => k.textContent)`)
    expect(keys).toEqual(['due date', 'Café'])
    ok(dir, 'eval', `document.getElementById('prop-due date').focus()`)
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'later')
    const text = await until(onDisk, (content) => content.includes('due date: later\n'))
    expect(text).toBe('---\ndue date: later\nCafé: open\n---\n\n# Plan\n')
  })
})
