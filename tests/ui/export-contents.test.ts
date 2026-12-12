/**
 * An exported contents list names each heading by the words the page shows for it (PROGRESS.md decision 254).
 * It dropped every `* _ ~` from the heading's source, so "snake_case_name" was listed as "snakecasename", and a
 * link kept its brackets.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-export-contents-'))

beforeAll(() => {
  writeVault(vault, {
    'Guide.md': '# Guide\n\n```toc\nlevels: 2\n```\n\n## snake_case_name\n\nOne.\n\n## See [[Plan|the plan]]\n\nTwo.\n',
    'Plan.md': '# Plan\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

describe('the contents list of an exported note (decision 254)', () => {
  it('names each heading as the page shows it', () => {
    const file = path.join(out, 'Guide.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Guide.md')").value).toBe(file)
    const rows = [...fs.readFileSync(file, 'utf8').matchAll(/class="md-toc__row"[^>]*><a href="#[^"]*">([^<]*)<\/a>/g)].map((row) => row[1])
    expect(rows).toEqual(['snake_case_name', 'See the plan'])
  })
})
