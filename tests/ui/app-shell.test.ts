/**
 * The app shell's medium friction items (PROGRESS.md decision 122): a save
 * conflict that blamed "another device" and offered nothing to look at,
 * errors that expired or were pushed out by a "Saved", a trash reachable only
 * from the palette, a keybinding list that could not be searched by key, the
 * same favourites in every vault, and a window that would not go below
 * 940 by 620.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { KEYS, ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const otherVault = path.join(dir, 'other-vault')

beforeAll(() => {
  writeVault(vault, {
    'Clash.md': 'Original.\n',
    'Discarded.md': '# Discarded\n\nA line worth reading before restoring.\n'
  })
  writeVault(otherVault, { 'Welcome.md': '# Welcome to the other vault\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Toast {
  message: string
  tone: string
  action?: { label: string }
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const toasts = (): Toast[] => ok(dir, 'state', 'toasts').toasts as Toast[]
const messages = (): string[] => toasts().map((toast) => toast.message)
const view = (): string => ok(dir, 'state', 'view').view as string
const readJson = (file: string): Record<string, unknown> => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {})

describe('1. a note changed outside Stone while it was being edited', () => {
  it('says the file was changed outside Stone, names the copy kept, and offers Compare', async () => {
    ok(dir, 'call', 'openNote', '"Clash.md"', '{"keep":true}')
    await until(() => (ok(dir, 'doc') as { content: string }).content, (text) => text === 'Original.\n', 10_000)
    ok(dir, 'call', 'setDoc', '"Clash.md"', JSON.stringify('Mine.\n'))
    fs.writeFileSync(path.join(vault, 'Clash.md'), 'Theirs.\n')
    ok(dir, 'call', 'saveDoc', '"Clash.md"')
    const toast = await until(() => toasts().find((shown) => shown.message.includes('outside Stone')), Boolean, 10_000)
    expect(toast?.message).toMatch(/kept as “Clash \(conflict [^)]+\)”/)
    expect(toast?.action?.label).toBe('Compare')
    expect(messages().some((message) => message.includes('Another device'))).toBe(false)
    expect(fs.readFileSync(path.join(vault, 'Clash.md'), 'utf8')).toBe('Mine.\n')
  })

  it('shows the copy kept beside the note when Compare is clicked', async () => {
    ok(dir, 'click', 'css=.toast >> text=Compare')
    await until(() => evalIn<string>("document.querySelector('.cm-compare')?.innerText ?? ''"), (bar) => bar.includes('Clash (conflict'))
    ok(dir, 'run', 'stop-comparing')
  })

  it('lets the next toast expire, though the one clicked went from under the pointer', async () => {
    // The pointer held the stack when it reached Compare, and the stack emptied without it ever leaving.
    ok(dir, 'hover', 'css=.titlebar')
    ok(dir, 'call', 'toast', '"Compared."', '"success"')
    await until(messages, (shown) => !shown.includes('Compared.'), 15_000)
  }, 30_000)
})

describe('2. errors stay until dismissed', () => {
  it('keeps an error on screen when four other toasts come after it', () => {
    // A pointer resting on the stack holds every toast, which is not what this is about.
    ok(dir, 'hover', 'css=.titlebar')
    ok(dir, 'call', 'toast', '"The disk is full."', '"error"')
    for (const n of [1, 2, 3, 4]) ok(dir, 'call', 'toast', JSON.stringify(`Saved ${n}.`), '"success"')
    expect(messages()).toContain('The disk is full.')
    expect(messages()).toHaveLength(4)
  })

  it('keeps the error after the others have gone, and closes it when dismissed', async () => {
    await until(messages, (shown) => shown.join() === 'The disk is full.', 15_000)
    ok(dir, 'click', 'css=.toast--error .toast__close')
    await until(messages, (shown) => shown.length === 0)
  }, 30_000)
})

describe('3. the trash', () => {
  const previewText = (): string => evalIn("document.querySelector('.trash__preview')?.innerText ?? ''")

  it('opens from a button at the foot of the sidebar', async () => {
    expect(ok(dir, 'call', 'deleteNote', '"Discarded.md"', 'true').value).toMatch(/^\.trash\//)
    ok(dir, 'click', 'css=.sidebar__foot [aria-label="Trash"]')
    await until(view, (shown) => shown === 'trash')
  })

  it('gives a small trashed note’s size in bytes, where it said “0.0 kB” (decision 178)', async () => {
    const row = (): string => evalIn("document.querySelector('.trashrow')?.innerText ?? ''")
    await until(row, (text) => text.includes('Discarded'))
    expect(row()).toMatch(/· 52 bytes/)
  })

  it('shows what a trashed note holds when its row is clicked', async () => {
    ok(dir, 'click', 'css=.trashrow >> text=Discarded')
    await until(previewText, (text) => text.includes('A line worth reading before restoring.'))
  })

  it('goes back to the notes with Escape', async () => {
    ok(dir, 'press', 'Escape')
    await until(view, (shown) => shown === 'notes')
  })

  it('goes back to the notes with Back', async () => {
    ok(dir, 'run', 'view-trash')
    await until(view, (shown) => shown === 'trash')
    ok(dir, 'press', KEYS.back)
    await until(view, (shown) => shown === 'notes')
  })
})

describe('4. the keybinding list', () => {
  const FILTER = 'css=.settings__pane input[placeholder="Filter commands…"]'
  const shownCommands = (): string[] =>
    evalIn("[...document.querySelectorAll('[data-settings-group] .row')].filter((row) => row.checkVisibility()).map((row) => row.querySelector('b').textContent)")
  const rowText = (label: string): string =>
    evalIn(`[...document.querySelectorAll('[data-settings-group] .row')].find((row) => row.querySelector('b').textContent === ${JSON.stringify(label)})?.innerText ?? ''`)

  it('finds the commands on a key when the key is typed in the filter', async () => {
    ok(dir, 'press', 'Mod+,')
    await until(() => evalIn<boolean>("document.querySelector('.settings__pane') !== null"), Boolean)
    ok(dir, 'type', 'cmd+k', '--into', FILTER)
    await until(shownCommands, (rows) => rows.includes('Search notes, or run a command'))
    expect(shownCommands()).not.toContain('Go to a file')
  })

  it('finds a command by its id read as words, VS Code’s name for it, here and in the palette (decision 168)', async () => {
    const wrapping = (rows: string[]): boolean => rows.some((row) => /^(Stop wrapping|Wrap) long lines$/.test(row))
    ok(dir, 'click', FILTER, '--triple')
    ok(dir, 'type', 'word wrap')
    await until(shownCommands, wrapping)
    ok(dir, 'press', 'Escape')
    await until(() => evalIn<boolean>("document.querySelector('.settings__pane') !== null"), (open) => !open)
    ok(dir, 'press', 'Mod+K')
    await until(() => evalIn<boolean>("document.activeElement?.closest('.palette') != null"), (inside) => inside)
    ok(dir, 'type', 'word wrap')
    await until(() => evalIn<string[]>("[...document.querySelectorAll('.palette__row .palette__label')].map((r) => r.textContent)"), wrapping)
    ok(dir, 'press', 'Escape')
    ok(dir, 'press', 'Mod+,')
    await until(() => evalIn<boolean>("document.querySelector('.settings__pane') !== null"), Boolean)
  })

  it('names the command a chord is also bound to', async () => {
    ok(dir, 'call', 'updateSettings', JSON.stringify({ keybindings: { 'toggle-sidebar': ['Mod+Alt+B'] } }))
    ok(dir, 'click', FILTER, '--triple')
    ok(dir, 'type', 'Toggle the sidebar')
    await until(() => rowText('Toggle the sidebar'), (text) => text.includes('Also bound to “Toggle the side panel”'))
    ok(dir, 'call', 'updateSettings', JSON.stringify({ keybindings: {} }))
    ok(dir, 'press', 'Escape')
  })
})

describe('5. a small window', () => {
  const size = (): number[] => evalIn('[window.innerWidth, window.innerHeight]')
  const panelOpen = (): boolean => ok(dir, 'state', 'panelOpen').panelOpen as boolean
  const editorWidth = (): number => evalIn("Math.round(document.querySelector('.panes__pane').getBoundingClientRect().width)")
  const sidebarShown = (): boolean => evalIn("document.querySelector('.sidebar') !== null")

  it('can be made as small as 600 by 400', async () => {
    ok(dir, 'resize', '600x400')
    await until(size, ([width, height]) => width === 600 && height === 400)
  })

  it('leaves the editor room to write in beside the sidebar', () => {
    expect(sidebarShown()).toBe(true)
    expect(editorWidth()).toBeGreaterThanOrEqual(300)
  })

  it('folds the side panel to its icons while there is no room for it, and opens it again when there is', async () => {
    ok(dir, 'resize', '1280x820')
    ok(dir, 'call', 'setSidePanel', '"outline"')
    await until(panelOpen, (open) => open)
    ok(dir, 'resize', '600x400')
    await until(panelOpen, (open) => !open)
    expect(editorWidth()).toBeGreaterThanOrEqual(300)
    ok(dir, 'resize', '1280x820')
    await until(panelOpen, (open) => open)
  })

  it('keeps a panel opened by hand in a narrow window inside it, its rail and close button too (decision 164)', async () => {
    ok(dir, 'resize', '760x500')
    await until(size, ([width]) => width === 760)
    await until(panelOpen, (open) => !open)
    ok(dir, 'call', 'setSidePanel', '"outline"')
    await until(panelOpen, (open) => open)
    const edges = (): { rail: number; body: number } =>
      evalIn("({ rail: Math.round(document.querySelector('.inspector__rail').getBoundingClientRect().right), body: Math.round(document.querySelector('.inspector__body')?.getBoundingClientRect().width ?? 0) })")
    await until(edges, (edge) => edge.rail <= 760 && edge.body > 0)
    expect(editorWidth()).toBeGreaterThanOrEqual(290)
    ok(dir, 'resize', '1280x820')
    await until(size, ([width]) => width === 1280)
  })

  it('hides the sidebar with Toggle the sidebar, and shows it again', async () => {
    ok(dir, 'run', 'toggle-sidebar')
    await until(sidebarShown, (shown) => !shown)
    ok(dir, 'run', 'toggle-sidebar')
    await until(sidebarShown, (shown) => shown)
  })
})

describe('6. favourites belong to their vault', () => {
  it('keeps a vault’s favourites in the vault’s settings, not the app’s', async () => {
    ok(dir, 'call', 'toggleFavorite', '"Clash.md"')
    await until(() => readJson(path.join(vault, '.stone/settings.json')).favorites as string[] | undefined, (stars) => stars?.includes('Clash.md') ?? false)
    expect(readJson(path.join(dir, 'user-data/settings.json')).favorites ?? []).not.toContain('Clash.md')
  })

  it('follows a starred note through a rename, and through a move of its folder (decision 162)', async () => {
    const stars = (): string[] => (readJson(path.join(vault, '.stone/settings.json')).favorites as string[] | undefined) ?? []
    ok(dir, 'call', 'renameNote', '"Clash.md"', '"Clash renamed"')
    await until(stars, (now) => now.includes('Clash renamed.md') && !now.includes('Clash.md'))
    ok(dir, 'call', 'moveNote', '"Clash renamed.md"', '"Starred"')
    await until(stars, (now) => now.includes('Starred/Clash renamed.md'))
    ok(dir, 'call', 'renameFolder', '"Starred"', '"Stars"')
    await until(stars, (now) => now.includes('Stars/Clash renamed.md') && now.length === 1)
  })

  it('shows none of them in another vault', async () => {
    ok(dir, 'call', 'toggleFavorite', '"Welcome.md"')
    await until(() => ok(dir, 'state', 'settings').settings.favorites as string[], (stars) => stars.includes('Welcome.md'))
    ok(dir, 'call', 'openVault', JSON.stringify(otherVault))
    await until(() => ctl(dir, 'state', 'vaultPath').json?.vaultPath, (open) => open === otherVault, 20_000)
    await until(() => ctl(dir, 'state', 'settings').json?.settings?.favorites as string[] | undefined, (stars) => Array.isArray(stars) && !stars.includes('Welcome.md'), 10_000)
  })
})
