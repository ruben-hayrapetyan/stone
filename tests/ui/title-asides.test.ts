/**
 * A first heading that repeats the note's name is printed once, whatever asides it holds (PROGRESS.md decision 250).
 * "# Plan %%draft%%" read as other words than "Plan", so the export printed the title and then the heading again.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-title-asides-'))

beforeAll(() => {
  writeVault(vault, { 'Plan.md': '# Plan %%draft%%\n\nThe goals.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('a title heading with an aside, exported (decision 250)', () => {
  it('prints the title once', () => {
    const file = path.join(out, 'Plan.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Plan.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body.match(/>Plan<\/h1>/g)).toHaveLength(1)
    expect(body).toContain('The goals.')
  })
})
