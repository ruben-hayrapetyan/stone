/**
 * Batch B of the VS Code features (PROGRESS.md): splits above and below, pinned
 * tabs and the open editors list, zen mode, recent vaults, a vault's own
 * settings, and replacing one match at a time, driven in the real app.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Tab { id: string; relPath: string; pinned?: boolean }
interface Pane { tabs: Tab[]; active: number; column?: string; height?: number }

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const panes = (): Pane[] => ok(dir, 'state', 'panes').panes as Pane[]
const press = (...chords: string[]): void => {
  for (const chord of chords) ok(dir, 'press', chord)
}
const read = (rel: string): string => fs.readFileSync(path.join(vault, rel), 'utf8')

async function open(relPath: string, options = '{"keep":true}'): Promise<void> {
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), options)
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
}

describe('8. splits above and below', () => {
  const columns = (): number[] => evalIn("[...document.querySelectorAll('.panes__column')].map((c) => c.querySelectorAll(':scope > .panes__pane').length)")

  it('splits down into the same column, and right into a new one', async () => {
    await addNotes({ 'Split/One.md': '# One\n', 'Split/Two.md': '# Two\n' })
    await open('Split/One.md')
    ok(dir, 'run', 'split-down')
    await until(columns, (shape) => shape.join() === '2')
    ok(dir, 'run', 'split')
    await until(columns, (shape) => shape.join() === '1,1' || shape.join() === '2,1')
    expect(columns()).toEqual([2, 1])
  })

  it('stops at six panes', async () => {
    for (let i = 0; i < 5; i++) ok(dir, 'run', 'split-down')
    await until(() => panes().length, (n) => n === 6)
    ok(dir, 'run', 'split-down')
    expect(panes()).toHaveLength(6)
  })

  it('resizes stacked panes with the divider between them', async () => {
    while (panes().length > 2) ok(dir, 'call', 'closePane', String(panes().length - 1))
    await until(columns, (shape) => shape.join() === '2')
    const heights = (): number[] => evalIn("[...document.querySelectorAll('.panes__column:first-child > .panes__pane')].map((p) => Math.round(p.getBoundingClientRect().height))")
    const before = heights()
    const at = evalIn<{ x: number; y: number }>("(() => { const r = document.querySelector('.panes__divider--row').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top) } })()")
    ok(dir, 'drag', 'css=.panes__divider--row', `${at.x},${at.y + 80}`)
    await until(heights, (now) => now[0] > before[0] + 40)
  })

  it('splits down with the split button and Alt', async () => {
    while (panes().length > 1) ok(dir, 'call', 'closePane', String(panes().length - 1))
    ok(dir, 'click', 'css=[aria-label="Split the editor"]', '--mods', 'Alt')
    await until(columns, (shape) => shape.join() === '2')
    ok(dir, 'call', 'closePane', '1')
  })
})

describe('9. pinned tabs and the open editors list', () => {
  const tabNames = (): string[] => evalIn("[...document.querySelectorAll('.panes__pane[data-active=\"true\"] .tab')].map((t) => t.innerText.trim() + (t.dataset.pinned ? '*' : ''))")

  it('pins a tab first in the strip, and Close others keeps it', async () => {
    await addNotes({ 'Pins/A.md': 'a\n', 'Pins/B.md': 'b\n', 'Pins/C.md': 'c\n' })
    await open('Pins/A.md')
    await open('Pins/B.md')
    await open('Pins/C.md')
    ok(dir, 'run', 'pin-tab')
    await until(tabNames, (names) => names[0] === 'C*')
    await open('Pins/A.md')
    const a = panes()[0].tabs.find((t) => t.relPath === 'Pins/A.md')!
    ok(dir, 'call', 'closeOtherTabs', '0', JSON.stringify(a.id))
    await until(tabNames, (names) => names.join() === 'C*,A')
  })

  it('keeps a pinned tab open on ⌘W and says why', async () => {
    await open('Pins/C.md')
    const result = ok(dir, 'press', 'Mod+w')
    expect(JSON.stringify(result.events?.toasts ?? [])).toContain('pinned')
    expect(panes().flatMap((p) => p.tabs.map((t) => t.relPath))).toContain('Pins/C.md')
  })

  it('lists every open tab by split, and a click goes to one', async () => {
    ok(dir, 'run', 'split')
    await until(() => panes().length, (n) => n === 2)
    ok(dir, 'run', 'open-editors')
    await until(() => evalIn<string>("document.querySelector('.open-editors')?.innerText ?? ''"), (text) => text.includes('C') && text.toLowerCase().includes('split 2'))
    ok(dir, 'click', 'css=.open-editors__row[data-pane="0"] >> text=C')
    await until(() => ok(dir, 'state', 'activePane').activePane as number, (pane) => pane === 0)
    ok(dir, 'call', 'closePane', '1')
  })

  it('unpins with the pin on the tab', async () => {
    ok(dir, 'click', 'css=.tab[data-pinned] .tab__pin')
    await until(tabNames, (names) => !names.some((n) => n.endsWith('*')))
  })
})

describe('10. zen mode', () => {
  const zen = (): boolean => evalIn("document.querySelector('.app').hasAttribute('data-zen')")
  const shown = (selector: string): boolean => evalIn(`(() => { const el = document.querySelector('${selector}'); return Boolean(el && el.getBoundingClientRect().height > 0) })()`)

  it('hides everything but the text, and Escape twice leaves it', async () => {
    await open('Pins/A.md')
    ok(dir, 'run', 'zen-mode')
    await until(zen, (on) => on)
    expect(shown('.sidebar')).toBe(false)
    expect(shown('.tabstrip')).toBe(false)
    expect(shown('.status-bar')).toBe(false)
    expect(shown('.cm-content')).toBe(true)
    press('Escape', 'Escape')
    await until(zen, (on) => !on)
    expect(shown('.tabstrip')).toBe(true)
  })
})

describe('11. recent vaults', () => {
  /** The open vault, or null while the window reloads into another. */
  const vaultNow = (): string | null => {
    try {
      return ok(dir, 'state', 'vaultPath').vaultPath as string
    } catch {
      return null
    }
  }

  it('remembers each vault opened, and opens one from the list', async () => {
    const other = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-ui-other-'))
    fs.writeFileSync(path.join(other, 'Elsewhere.md'), '# Elsewhere\n')
    // The window reloads into the vault it opens, so the call is not waited on.
    ok(dir, 'eval', `window.stone.vault.open(${JSON.stringify(other)}).then(() => location.reload()) && true`)
    await until(vaultNow, (p) => p !== null && fs.realpathSync(p) === fs.realpathSync(other), 15000)
    ok(dir, 'run', 'open-recent-vault')
    const rows = (): string[] => evalIn("[...document.querySelectorAll('[aria-label=\"Open a recent vault\"] .palette__row')].map((r) => r.innerText)")
    await until(rows, (list) => list.length === 1 && list[0].startsWith(path.basename(vault)))
    ok(dir, 'click', 'css=[aria-label="Open a recent vault"] .palette__row')
    await until(vaultNow, (p) => p !== null && fs.realpathSync(p) === fs.realpathSync(vault), 15000)
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.app'))"), (ready) => ready)
  })
})

describe('12. a vault’s own settings', () => {
  const settingsFile = (): string => path.join(vault, '.stone', 'settings.json')

  it('takes the vault’s inbox folder over the app’s, and writes changes to it back there', async () => {
    fs.mkdirSync(path.dirname(settingsFile()), { recursive: true })
    fs.writeFileSync(settingsFile(), '{ "inboxFolder": "Vault inbox" }\n')
    await until(() => ok(dir, 'state', 'settings').settings?.inboxFolder as string, (folder) => folder === 'Vault inbox', 8000)
    ok(dir, 'call', 'updateSettings', '{"inboxFolder": "Elsewhere"}')
    await until(() => JSON.parse(read('.stone/settings.json')).inboxFolder as string, (folder) => folder === 'Elsewhere')
  })

  it('says so when the file cannot be read, and keeps the app’s settings', async () => {
    fs.writeFileSync(settingsFile(), '{ "inboxFolder": ')
    await until(() => evalIn<string>("[...document.querySelectorAll('.toast')].map((t) => t.innerText).join('|')"), (text) => text.includes('settings.json'), 8000)
    fs.rmSync(settingsFile())
  })

  it('takes the error down once the file is fixed, and says a new one once (decision 172)', async () => {
    const said = (): string[] =>
      evalIn<string[]>("[...document.querySelectorAll('.toast')].map((t) => t.innerText).filter((text) => text.includes('settings.json'))")
    ok(dir, 'call', 'dismissAllToasts')
    fs.writeFileSync(settingsFile(), '{ "inboxFolder": ')
    await until(said, (shown) => shown.length === 1, 8000)
    fs.writeFileSync(settingsFile(), '{ "inboxFolder": "Fixed" }\n')
    await until(said, (shown) => shown.length === 0, 8000)
    fs.writeFileSync(settingsFile(), '{ "inboxFolder": 3 ')
    await until(said, (shown) => shown.length === 1, 8000)
    fs.writeFileSync(settingsFile(), '{ "inboxFolder": 4 ')
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(said()).toHaveLength(1)
    fs.rmSync(settingsFile())
    await until(said, (shown) => shown.length === 0, 8000)
  })

  it('marks in Settings what the vault’s file sets, as a change to it is written there (decision 172)', async () => {
    const marked = (): string[] =>
      evalIn<string[]>(
        "[...document.querySelectorAll('.modal .row')].filter((row) => row.querySelector('.row__vault')).map((row) => row.querySelector('.row__label b').textContent)"
      )
    fs.writeFileSync(settingsFile(), '{ "inboxFolder": "Vault inbox", "codeRunTimeout": 12 }\n')
    await until(() => ok(dir, 'state', 'settings').settings?.inboxFolder as string, (folder) => folder === 'Vault inbox', 8000)
    ok(dir, 'run', 'settings')
    await until(marked, (rows) => rows.length === 2, 8000)
    expect(marked()).toEqual(['New notes folder', 'Time limit'])
    fs.rmSync(settingsFile())
    await until(marked, (rows) => rows.length === 0, 8000)
    ok(dir, 'press', 'Escape')
  })
})

describe('13. replacing one match at a time', () => {
  const lines = (): string[] => evalIn("[...document.querySelectorAll('.hit__line')].map((l) => l.innerText)")

  it('previews each replacement, and replaces just the one chosen', async () => {
    await addNotes({ 'Rep/One.md': 'a quokka here\nand a quokka there\n', 'Rep/Two.md': 'quokka\n' })
    ok(dir, 'press', 'Escape')
    ok(dir, 'run', 'search')
    ok(dir, 'type', 'quokka', '--into', 'css=.searchview input')
    await until(() => lines().length, (n) => n === 3)
    ok(dir, 'click', 'css=.searchview__flags >> text=Replace')
    ok(dir, 'type', 'wallaby', '--into', 'css=.searchview__replace input')
    await until(() => evalIn<number>("document.querySelectorAll('.hit__line ins').length"), (n) => n === 3)
    ok(dir, 'hover', 'css=.hit__linerow:has([data-key="Rep/One.md:1:6"])')
    await until(() => evalIn<string>("getComputedStyle(document.querySelector('.hit__replace-one[data-key=\"Rep/One.md:1:6\"]')).opacity"), (o) => o === '1')
    ok(dir, 'click', 'css=.hit__replace-one[data-key="Rep/One.md:1:6"]')
    await until(() => read('Rep/One.md'), (text) => text === 'a quokka here\nand a wallaby there\n')
    expect(read('Rep/Two.md')).toBe('quokka\n')
    await until(() => lines().length, (n) => n === 2)
  })

  it('replaces every match in one note', async () => {
    ok(dir, 'click', 'css=.hit__replace-note[data-note="Rep/Two.md"]')
    await until(() => read('Rep/Two.md'), (text) => text === 'wallaby\n')
    expect(read('Rep/One.md')).toBe('a quokka here\nand a wallaby there\n')
  })
})
