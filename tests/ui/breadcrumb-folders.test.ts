/**
 * A folder in a note's breadcrumb shows the folder and writes nothing (PROGRESS.md decision 622, the fourth audit's
 * tabs-windows 6). Its crumb made a folder note, `Many/Many.md` holding `# Many`, unasked and unsaid, and opened it,
 * though decision 18 made folder notes something asked for through the folder's menu. Now a folder with a note of its
 * own opens it, and one without is shown open in the file tree with the keys on its row, as Obsidian shows it. Reveal
 * this note in the file tree did nothing while the tree was hidden; it brings the tree out now, as VS Code does.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Many/Note 20.md': '# Note 20\n',
    'Kept/Kept.md': '# Kept\n\nThe folder note.\n',
    'Kept/Inside.md': '# Inside\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const front = (): string | null => ok(dir, 'state').activeRelPath
const crumb = 'css=.panes__pane[data-active="true"] .note__crumb-link'

async function open(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(front, (now) => now === relPath)
}

describe('a folder in the breadcrumb (decision 622)', () => {
  it('without a note of its own is shown open in the tree, its row with the keys, and nothing is written', async () => {
    await open('Many/Note 20.md')
    // The tree closed, so the crumb has to bring it out.
    if (ok(dir, 'state').sidebarOpen) ok(dir, 'call', 'toggleSidebar')
    ok(dir, 'click', crumb)
    const row = () =>
      evalIn<{ path: string; open: string } | null>(`(() => {
        const el = document.activeElement
        return el?.dataset.kind === 'folder' ? { path: el.dataset.path, open: el.getAttribute('aria-expanded') } : null
      })()`)
    await until(row, (now) => now?.path === 'Many', 5000)
    expect(row()).toEqual({ path: 'Many', open: 'true' })
    expect(ok(dir, 'state').sidebarOpen).toBe(true)
    expect(fs.existsSync(path.join(vault, 'Many', 'Many.md'))).toBe(false)
    expect(front()).toBe('Many/Note 20.md')
  })

  it('with a note of its own opens that note', async () => {
    await open('Kept/Inside.md')
    ok(dir, 'click', crumb)
    await until(front, (now) => now === 'Kept/Kept.md', 5000)
  })

  it('shares its way with Reveal this note in the file tree, which brings out a hidden tree too', async () => {
    await open('Kept/Inside.md')
    if (ok(dir, 'state').sidebarOpen) ok(dir, 'call', 'toggleSidebar')
    ok(dir, 'run', 'reveal-in-tree')
    const focused = (): string | null => evalIn(`document.activeElement?.dataset?.path ?? null`)
    await until(focused, (path) => path === 'Kept/Inside.md', 5000)
  })

  it('says which it will do', async () => {
    const tip = (): string =>
      evalIn(`document.querySelector('.panes__pane[data-active="true"] .note__crumb-link')?.dataset.tip ?? ''`)
    await open('Kept/Inside.md')
    expect(tip()).toBe('Open the folder note for Kept')
    await open('Many/Note 20.md')
    expect(tip()).toBe('Show Many in the file tree')
  })
})
