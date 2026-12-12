/**
 * The Properties panel shows and writes a property at the frontmatter's top level, beside a nested key of the same
 * name (PROGRESS.md decision 312). It showed the nested value, and typing rewrote the nested line, which left two
 * `status` keys that YAML refuses.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Plan.md': '---\nproject:\n  status: draft\nstatus: active\n---\n\n# Plan\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const onDisk = (): string => fs.readFileSync(path.join(vault, 'Plan.md'), 'utf8')

describe('a property beside a nested key of the same name (decision 312)', () => {
  it('shows the top level’s value, and typing changes that one alone', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Plan.md'))
    await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Plan.md')
    if (!evalIn<boolean>(`document.querySelector('.props') !== null`)) ok(dir, 'run', 'properties')
    await until(() => evalIn<boolean>(`document.querySelector('.props') !== null`), Boolean)
    expect(evalIn<string>(`document.getElementById('prop-status')?.value ?? null`)).toBe('active')
    ok(dir, 'click', 'css=#prop-status')
    ok(dir, 'press', 'Mod+A')
    ok(dir, 'type', 'done')
    const text = await until(onDisk, (content) => content.includes('status: done\n'))
    expect(text).toBe('---\nproject:\n  status: draft\nstatus: done\n---\n\n# Plan\n')
  })
})
