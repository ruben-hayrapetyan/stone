/**
 * A note whose extension is written in capitals, `README.MD`, is named and renamed as any other (PROGRESS.md decision
 * 293). Its title field and its search hits called it "README.MD" beside a tree that said "README", and renaming it
 * left the links to it on the old name.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'README.MD': 'Intro to the stone.\n',
    'Links.md': 'See [[README]] and [r](README.MD).\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(expression: string): T => ok(dir, 'eval', expression).value as T
const title = (): string => evalIn("document.querySelector('.note[data-focused=\"true\"] .note__title')?.value ?? ''")
const hitNotes = (): string[] => evalIn("[...document.querySelectorAll('.hit .hit__path')].map((p) => p.textContent)")
const onDisk = (rel: string): string => fs.readFileSync(path.join(vault, rel), 'utf8')

describe('a note named README.MD (decision 293)', () => {
  it('is called README in its title and in the search', async () => {
    ok(dir, 'call', 'openNote', '"README.MD"', '{"keep":true}')
    expect(await until(title, (shown) => shown !== '', 8000)).toBe('README')
    ok(dir, 'run', 'search')
    ok(dir, 'click', 'css=.searchview input')
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'stone')
    expect(await until(hitNotes, (found) => found.length > 0, 8000)).toEqual(['README'])
  })

  it('takes the links to it along when it is renamed from its title', async () => {
    ok(dir, 'press', 'Escape')
    ok(dir, 'call', 'openNote', '"README.MD"', '{"keep":true}')
    await until(title, (shown) => shown !== '', 8000)
    ok(dir, 'click', 'css=.note[data-focused="true"] .note__title')
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'Guide')
    ok(dir, 'press', 'Enter')
    expect(await until(() => onDisk('Links.md'), (text) => !text.includes('README'), 8000)).toBe('See [[Guide]] and [r](Guide.md).\n')
  })
})
