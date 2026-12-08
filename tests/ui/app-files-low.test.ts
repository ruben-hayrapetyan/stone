/**
 * The app and files items left over from the 2026-11-30 audit (PROGRESS.md
 * decision 125): text that named the wrong key, a decision number or a
 * "backup"; a new window that offered to make a vault instead of opening a
 * recent one; frontmatter that could not be read showing as no properties; no
 * key to move between the tree, the note, the side panel and the status bar; a
 * tree with no indent guides whose folders were announced by their count; a
 * breadcrumb that dropped every folder in a split; and a tab strip that left its
 * active tab out of sight when it narrowed.
 */
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { IS_MAC, ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const otherVault = path.join(path.dirname(vault), 'Other notes')

const BROKEN = '---\ntitle: Broken\ntags: [a, b\n---\n\nBody.\n'

beforeAll(() => {
  writeVault(vault, {
    'Home.md': '# Home\n\nWelcome home.\n',
    'Broken.md': BROKEN,
    'Projects/Alpha Team/Spec.md': '# Spec\n\nThe spec.\n',
    'Projects/Alpha Team/Research Notes/Quarterly Reviews/Findings.md': '# Findings\n',
    ...Object.fromEntries(Array.from({ length: 7 }, (_, i) => [`Tabs/A rather long note name ${i}.md`, `# Tab ${i}\n`]))
  })
  writeVault(otherVault, { 'Elsewhere.md': '# Elsewhere\n' })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ recentVaults: [otherVault] }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Pane {
  tabs: { relPath: string }[]
  active: number
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const panes = (): Pane[] => ok(dir, 'state', 'panes').panes as Pane[]
const activeRelPath = (): string | null => ok(dir, 'state', 'activeRelPath').activeRelPath as string | null
const messages = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((t) => t.message)

const onePane = async (): Promise<void> => {
  for (let n = panes().length; n > 1; n--) ok(dir, 'call', 'closePane', String(n - 1))
  await until(() => panes().length, (count) => count === 1)
}

const open = async (relPath: string, opts: Record<string, unknown> = { keep: true }): Promise<void> => {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify(opts))
  await until(activeRelPath, (active) => active === relPath)
}

const closePanel = (): void => {
  if (ok(dir, 'state', 'panelOpen').panelOpen) ok(dir, 'run', 'toggle-panel')
}

describe('1. what the app says', () => {
  const rowText = (title: string): string =>
    evalIn(`[...document.querySelectorAll('.settings__pane .row')].find((row) => row.querySelector('b')?.textContent === ${JSON.stringify(title)})?.innerText ?? ''`)

  it('names the key Canvas is on, no decision numbers and no two settings alike, in Settings', async () => {
    ok(dir, 'run', 'settings')
    await until(() => rowText('Show Canvas in the view bar'), (text) => text !== '')
    expect(rowText('Show Canvas in the view bar')).toContain(IS_MAC ? '⌘3' : 'Ctrl+3')
    expect(evalIn<string>("document.querySelector('.settings__pane').innerText")).not.toMatch(/decision \d+/)
    const titles = evalIn<string[]>("[...document.querySelectorAll('.settings__pane .row__label > b')].map((b) => b.textContent.trim())")
    expect(titles).toContain('Theme')
    expect(titles.filter((title, index) => titles.indexOf(title) !== index)).toEqual([])
    ok(dir, 'press', 'Escape')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.settings__pane'))"), (shown) => !shown)
  })

  it('calls a note a note in the sidebar, as everywhere else, not a page', () => {
    const sidebar = evalIn<{ button: string; search: string; count: string; text: string }>(`(() => ({
      button: document.querySelector('.sidebar__new').textContent.trim(),
      search: document.querySelector('.sidebar input[type=search], .sidebar input').getAttribute('placeholder'),
      count: document.querySelector('.sidebar__foot--stats').textContent,
      text: document.querySelector('.sidebar').innerText
    }))()`)
    expect(sidebar).toMatchObject({ button: 'New note', search: 'Search notes', count: expect.stringMatching(/\d+ notes?/) })
    expect(sidebar.text).not.toMatch(/\bpages?\b/i)
  })

  it('calls a restored version a version, as the Versions panel does', async () => {
    await onePane()
    await open('Home.md')
    ok(dir, 'click', 'has=Welcome home')
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' Edited.')
    await until(() => ok(dir, 'doc').dirty as boolean, (dirty) => !dirty, 10_000)
    ok(dir, 'call', 'loadSnapshots')
    const [kept] = await until(() => ok(dir, 'state', 'backups').backups as { id: string }[], (list) => list.length > 0)
    ok(dir, 'call', 'restoreBackup', JSON.stringify(kept.id))
    await until(messages, (shown) => shown.includes('Earlier version restored.'))
    expect(messages()).not.toContain('Backup restored.')
  })
})

describe('2. frontmatter that cannot be read', () => {
  const panelText = (): string => evalIn("document.querySelector('.inspector__scroll')?.innerText ?? ''")

  it('says so in Properties, with where it broke, and goes there', async () => {
    await onePane()
    await open('Broken.md')
    ok(dir, 'run', 'properties')
    await until(panelText, (text) => text.includes('can’t be read'))
    expect(panelText()).not.toContain('Add a property')

    // The parser only notices the open bracket after the block ends; the panel names the line it is on, as Problems does.
    const tagsLine = BROKEN.split('\n').indexOf('tags: [a, b') + 1
    expect(panelText()).toContain(`(line ${tagsLine})`)

    ok(dir, 'click', 'css=.inspector__scroll >> text=Show in note')
    await until(() => (ok(dir, 'doc') as { selection: { line: number } }).selection.line, (line) => line === tagsLine)
    expect(evalIn<boolean>("document.activeElement?.classList.contains('cm-content') ?? false")).toBe(true)
    closePanel()
  })
})

describe('3. F6 between the regions', () => {
  const region = (): string | null =>
    evalIn(`(() => {
      const at = document.activeElement
      if (!at) return null
      if (at.closest('.sidebar__list')) return 'tree'
      if (at.closest('.panes .cm-content')) return 'note'
      if (at.closest('.inspector')) return 'panel'
      if (at.closest('.status-bar')) return 'status'
      return null
    })()`)
  const press = async (key: string, expected: string): Promise<void> => {
    ok(dir, 'press', key)
    await until(region, (now) => now === expected)
  }

  it('goes from the note to the status bar, the tree and back to the note, and backwards with Shift', async () => {
    await onePane()
    closePanel()
    await open('Home.md')
    ok(dir, 'click', 'has=Welcome home')
    await until(region, (now) => now === 'note')

    await press('F6', 'status')
    await press('F6', 'tree')
    expect(evalIn<string | null>("document.activeElement?.closest('[data-treerow]')?.dataset.path ?? null")).toBe('Home.md')
    await press('F6', 'note')
    await press('Shift+F6', 'tree')
  })

  it('takes in the side panel when it is open', async () => {
    ok(dir, 'run', 'outline')
    await until(() => ok(dir, 'state', 'panelOpen').panelOpen as boolean, Boolean)
    ok(dir, 'run', 'focus-note')
    await until(region, (now) => now === 'note')
    await press('F6', 'panel')
    closePanel()
  })

  it('has a command for each region in the palette', async () => {
    ok(dir, 'run', 'focus-tree')
    await until(region, (now) => now === 'tree')
    ok(dir, 'run', 'focus-note')
    await until(region, (now) => now === 'note')
    ok(dir, 'run', 'focus-panel')
    await until(region, (now) => now === 'panel')
    expect(ok(dir, 'state', 'panelOpen').panelOpen).toBe(true)
    closePanel()
  })
})

describe('4. the file tree and the breadcrumb', () => {
  const row = (relPath: string): string => `document.querySelector('.sidebar__list [data-treerow][data-path=${JSON.stringify(JSON.stringify(relPath)).slice(1, -1)}]')`

  it('draws a guide for each level a row is nested in', async () => {
    await onePane()
    await open('Projects/Alpha Team/Spec.md')
    await until(() => evalIn<boolean>(`Boolean(${row('Projects/Alpha Team/Spec.md')})`), Boolean)
    const guides = (relPath: string): { width: string; image: string } =>
      evalIn(`(() => { const style = getComputedStyle(${row(relPath)}, '::before'); return { width: style.width, image: style.backgroundImage } })()`)
    expect(guides('Projects/Alpha Team/Spec.md')).toMatchObject({ width: '28px', image: expect.stringContaining('gradient') })
    expect(guides('Home.md').width).toBe('0px')
  })

  it('names a folder row by its name and what it holds, not by its count alone', async () => {
    const label = evalIn<string | null>(`${row('Projects')}?.getAttribute('aria-label') ?? null`)
    expect(label).toMatch(/^Projects, \d+ notes?$/)
  })

  it('keeps the nearest folder in the breadcrumb of a split, drops outer ones whole, and leaves the name alone', async () => {
    await onePane()
    closePanel()
    await open('Projects/Alpha Team/Research Notes/Quarterly Reviews/Findings.md')
    ok(dir, 'call', 'splitPane', '"right"')
    await until(() => panes().length, (count) => count === 2)
    interface Crumbs {
      shown: string[]
      cut: string[]
      nameCut: boolean
    }
    const crumbs = (): Crumbs =>
      evalIn(`(() => {
        const head = document.querySelector('.panes__pane[data-pane-index="1"] .note__head')
        const clip = (head.querySelector('.note__trail') ?? head).getBoundingClientRect()
        const shown = [], cut = []
        for (const link of head.querySelectorAll('.note__crumb-link')) {
          const r = link.getBoundingClientRect()
          const width = Math.max(0, Math.min(r.right, clip.right) - Math.max(r.left, clip.left))
          const height = Math.max(0, Math.min(r.bottom, clip.bottom) - Math.max(r.top, clip.top))
          const whole = width >= r.width - 1 && height >= r.height - 1 && link.scrollWidth <= link.clientWidth
          if (whole) shown.push(link.textContent)
          else if (width > 0 && height > 0) cut.push(link.textContent)
        }
        const name = head.querySelector('.note__crumb-file .truncate')
        return { shown, cut, nameCut: name.scrollWidth > name.clientWidth }
      })()`)
    const folders = ['Projects', 'Alpha Team', 'Research Notes', 'Quarterly Reviews']
    const after = await until(crumbs, (now) => now.shown.includes('Quarterly Reviews'))
    expect(after).toMatchObject({ cut: [], nameCut: false })
    expect(after.shown.length).toBeLessThan(folders.length)
    expect(after.shown).toEqual(folders.slice(folders.length - after.shown.length))
  })
})

describe('5. a tab strip that narrows', () => {
  it('brings its active tab back into sight', async () => {
    await onePane()
    closePanel()
    for (let i = 0; i < 7; i++) await open(`Tabs/A rather long note name ${i}.md`, { newTab: true, keep: true })
    const activeInSight = (): boolean =>
      evalIn(`(() => {
        const strip = document.querySelector('.panes__pane[data-pane-index="0"] .tabstrip__tabs').getBoundingClientRect()
        const tab = document.querySelector('.panes__pane[data-pane-index="0"] [role=tab][aria-selected="true"]').getBoundingClientRect()
        return tab.left >= strip.left - 1 && tab.right <= strip.right + 1
      })()`)
    await until(activeInSight, Boolean)

    ok(dir, 'call', 'splitPane', '"right"')
    ok(dir, 'run', 'outline')
    await until(() => panes().length, (count) => count === 2)
    await until(activeInSight, Boolean)
    closePanel()
  })
})

describe('6. a new window', () => {
  it('offers the vaults opened before, and opens one', async () => {
    await onePane()
    ok(dir, 'run', 'new-window')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.welcome'))"), Boolean, 15_000)
    const recent = (): string[] => evalIn("[...document.querySelectorAll('.welcome__recent b')].map((b) => b.textContent)")
    await until(recent, (names) => names.includes('Other notes') && names.includes(path.basename(vault)))

    ok(dir, 'click', 'css=.welcome__recent >> text=Other notes')
    await until(() => ok(dir, 'state', 'vaultPath').vaultPath as string | null, (opened) => opened === otherVault, 15_000)

    // Back to the first window for anything after this.
    ctl(dir, 'eval', 'setTimeout(() => window.close(), 50)')
    await until(() => ctl(dir, 'state', 'vaultPath').json?.vaultPath as string | undefined, (opened) => opened === vault, 15_000)
  })
})
