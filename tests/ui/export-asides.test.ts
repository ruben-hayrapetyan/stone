/**
 * An exported note reads `%%` asides a line at a time, as the editor shows them (PROGRESS.md decision 249). The
 * exporter cut asides from a paragraph joined into one line, so "a %%x" and "y%% b" on two lines made one aside and
 * the words between went missing; and a heading's aside was printed in the contents list.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-export-asides-'))

beforeAll(() => {
  writeVault(vault, {
    'Asides.md': '```toc\nlevels: 1-2\n```\n\n# Plan %%draft%%\n\nCosts 50%% now\nand 20%% later.\n\n## Next\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('a note with asides exported as HTML (decision 249)', () => {
  it('keeps the words of lines that hold no whole aside, and leaves a heading’s aside out of the contents', () => {
    const file = path.join(out, 'Asides.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Asides.md')").value).toBe(file)
    const body = fs.readFileSync(file, 'utf8').split('<body>')[1]
    expect(body).toContain('Costs 50%% now and 20%% later.')
    expect(body).not.toContain('draft')
  })
})
