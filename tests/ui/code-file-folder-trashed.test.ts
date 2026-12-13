/**
 * An open code file goes with its folder when the folder is moved to the trash in Stone (PROGRESS.md decision 476).
 * The tabs of the folder's notes closed, but a code or text file is open by its whole path, which the folder's path
 * passed by: its tab stayed open on a file in the trash, and typing in it failed with a message blaming something
 * outside Stone.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n', 'Doomed/tool.py': 'x = 1\n', 'Doomed/In.md': '# In\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const tabs = (): string[] => {
  const panes = ok(dir, 'state', 'panes').panes as { tabs: { relPath: string }[] }[]
  return panes.flatMap((pane) => pane.tabs.map((tab) => tab.relPath))
}
const active = (): string => String(ok(dir, 'state', 'activeRelPath').activeRelPath)

describe('a folder moved to the trash with a code file in it open (decision 476)', () => {
  it('closes the file’s tab, and its typing goes to the trash with it', async () => {
    const tool = path.join(vault, 'Doomed', 'tool.py')
    ok(dir, 'call', 'openNote', '"Home.md"')
    ok(dir, 'call', 'openDocument', JSON.stringify(tool))
    await until(active, (open) => open.endsWith('/Doomed/tool.py'))
    ok(dir, 'click', 'css=.text-file .cm-content')
    ok(dir, 'press', 'Mod+End')
    ok(dir, 'type', 'y = 2')
    ok(dir, 'call', 'deleteFolder', '"Doomed"', 'true')
    await until(tabs, (open) => !open.some((target) => target.includes('/Doomed/')), 8000)
    expect(fs.existsSync(path.join(vault, 'Doomed'))).toBe(false)
    const trashed = fs.readdirSync(path.join(vault, '.trash')).find((name) => name.startsWith('Doomed'))!
    expect(fs.readFileSync(path.join(vault, '.trash', trashed, 'tool.py'), 'utf8')).toContain('y = 2')
    const errors = (ok(dir, 'state', 'toasts').toasts as { tone: string }[]).filter((t) => t.tone === 'error')
    expect(errors).toEqual([])
  })
})
