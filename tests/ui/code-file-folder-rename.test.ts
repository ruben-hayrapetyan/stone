/**
 * An open code file follows its folder when the folder is renamed in Stone, and its typing is saved there (PROGRESS.md
 * decision 467). Its tab kept the old path, and typing in it could not be saved, with a message that blamed something
 * outside Stone for moving the folder.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, KEYS, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n', 'Proj/About.md': '# About\n', 'Proj/tool.py': 'x = 1\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const active = (): string => ok(dir, 'state', 'activeRelPath').activeRelPath as string

describe('an open code file whose folder is renamed in Stone (decision 467)', () => {
  it('is open at its new path, and its typing is saved there', async () => {
    ok(dir, 'call', 'openDocument', JSON.stringify(path.join(vault, 'Proj', 'tool.py')))
    await until(active, (open) => open.endsWith('/Proj/tool.py'))
    ok(dir, 'call', 'renameFolder', '"Proj"', '"Project"')
    await until(active, (open) => open.endsWith('/Project/tool.py'), 8000)
    await until(() => ok(dir, 'eval', "document.querySelector('.cm-content')?.textContent ?? ''").value, (text) =>
      String(text).includes('x = 1')
    )
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', 'y = 2')
    const file = path.join(vault, 'Project', 'tool.py')
    await until(() => fs.readFileSync(file, 'utf8'), (text) => text.includes('y = 2'), 8000)
    expect(fs.existsSync(path.join(vault, 'Proj'))).toBe(false)
    expect(JSON.stringify(ok(dir, 'state', 'toasts'))).not.toContain('is no longer there')
  })
})
