/**
 * Two-key shortcuts, VS Code's chords such as ⌘K ⌘S (PROGRESS.md decision 127).
 * ⌘K still opens the palette at once, as the user chose; a key with ⌘ pressed
 * straight after it runs the pair instead, and any other key goes to the palette
 * as before. A first key that runs nothing of its own waits for the second, and
 * whatever that key is, it is neither typed nor run on its own.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { IS_MAC, ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'A.md': 'alpha\n', 'B.md': 'bravo\n', 'C.md': 'charlie\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Tab { id: string; relPath: string; pinned?: boolean }
interface Pane { tabs: Tab[]; active: number }

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const press = (...keys: string[]): void => {
  for (const key of keys) ok(dir, 'press', key)
}
const content = (): string => ok(dir, 'doc').content as string
const panes = (): Pane[] => ok(dir, 'state', 'panes').panes as Pane[]
const paletteOpen = (): boolean => ok(dir, 'state', 'paletteOpen').paletteOpen as boolean
const settingsOpen = (): boolean => ok(dir, 'state', 'settingsOpen').settingsOpen as boolean
const themePickerOpen = (): boolean => evalIn("document.querySelector('[aria-label=\"Choose a theme\"]') !== null")
const zen = (): boolean => evalIn("document.querySelector('.app').hasAttribute('data-zen')")
const chordNote = (): string => evalIn("document.querySelector('.chord-note')?.textContent ?? ''")
const keybindings = (): Record<string, string[]> => ok(dir, 'state', 'settings').settings.keybindings
/** A shortcut as the platform writes it: ⌘ on a Mac, Ctrl elsewhere. */
const shown = (mac: string, other: string): string => (IS_MAC ? mac : other)
const settle = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

async function open(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
}

async function openPalette(): Promise<void> {
  press('Mod+K')
  await until(paletteOpen, (isOpen) => isOpen)
}

describe('1. ⌘K, then a key with ⌘', () => {
  it('⌘K ⌘T closes the palette ⌘K opened and opens the theme picker', async () => {
    await open('A.md')
    await openPalette()
    press('Mod+T')
    await until(themePickerOpen, (isOpen) => isOpen)
    expect(paletteOpen()).toBe(false)
    press('Escape')
    await until(themePickerOpen, (isOpen) => !isOpen)
  })

  it('leaves a letter after ⌘K to the palette, typed into its search as it always was', async () => {
    await openPalette()
    ok(dir, 'type', 't')
    await until(() => evalIn<string>("document.querySelector('.palette__input')?.value ?? ''"), (typed) => typed === 't')
    expect(themePickerOpen()).toBe(false)
    press('Escape')
    await until(paletteOpen, (isOpen) => !isOpen)
  })

  it('⌘K ⌘Z turns zen mode on, and the note is not undone', async () => {
    ok(dir, 'click', 'has=alpha')
    press('End')
    ok(dir, 'type', ' more')
    await until(content, (text) => text === 'alpha more\n')
    await openPalette()
    press('Mod+Z')
    await until(zen, (on) => on)
    await settle(300)
    expect(content()).toBe('alpha more\n')
    press('Escape', 'Escape')
    await until(zen, (on) => !on)
  })

  it('⌘K ⌘⇧Enter pins the tab, and the palette runs nothing of its own', async () => {
    await openPalette()
    press('Mod+Shift+Enter')
    await until(() => panes()[0].tabs.find((tab) => tab.relPath === 'A.md')?.pinned ?? false, (pinned) => pinned)
    expect(paletteOpen()).toBe(false)
    expect(content()).toBe('alpha more\n')
  })

  it('⌘K ⌘W closes the split’s tabs, all but the pinned one', async () => {
    await open('B.md')
    await open('C.md')
    await openPalette()
    press('Mod+W')
    await until(() => panes()[0].tabs.map((tab) => tab.relPath), (open) => open.join() === 'A.md')
  })

  it('⌘K ⌘S opens Settings at the shortcuts, with their filter ready to type in', async () => {
    await openPalette()
    press('Mod+S')
    await until(settingsOpen, (isOpen) => isOpen)
    await until(() => evalIn<string>("document.activeElement?.getAttribute('aria-label') ?? ''"), (label) => label === 'Filter commands by name or key')
    press('Escape')
    await until(settingsOpen, (isOpen) => !isOpen)
  })

  it('forgets ⌘K once another key is pressed: ⌘S after Escape is the save key again', async () => {
    await openPalette()
    press('Escape')
    await until(paletteOpen, (isOpen) => !isOpen)
    press('Mod+S')
    await settle(300)
    expect(settingsOpen()).toBe(false)
  })

  it('shows both keys beside the command in the palette', async () => {
    await openPalette()
    ok(dir, 'type', 'choose a theme')
    const hint = await until(
      () => evalIn<string>("[...document.querySelectorAll('.palette__row')].find((row) => row.textContent.includes('Choose a theme'))?.querySelector('.palette__kbd')?.textContent ?? ''"),
      (text) => text !== ''
    )
    expect(hint).toBe(shown('⌘K ⌘T', 'Ctrl+K Ctrl+T'))
    press('Escape')
  })

  it('shows the editor’s keys beside the language server’s commands, which are the editor’s alone (decision 173)', async () => {
    const hintOf = (label: string): string =>
      evalIn<string>(`[...document.querySelectorAll('.palette__row')].find((row) => row.textContent.includes(${JSON.stringify(label)}))?.querySelector('.palette__kbd')?.textContent ?? ''`)
    for (const [query, label, key] of [
      ['go to definition', 'Go to definition', 'F12'],
      ['find references', 'Find references', shown('⇧F12', 'Shift+F12')],
      ['rename symbol', 'Rename symbol', 'F2'],
      ['quick fix', 'Quick fix', shown('⌘.', 'Ctrl+.')]
    ]) {
      await openPalette()
      ok(dir, 'type', query)
      await until(() => hintOf(label), (text) => text !== '', 5000)
      expect(hintOf(label)).toBe(key)
      press('Escape')
      await until(paletteOpen, (isOpen) => !isOpen)
    }
  })

  it('leaves the pair off the menu bar, which can show one key only', () => {
    const { items } = ok(dir, 'menu') as { items: Array<{ path: string; accelerator?: string }> }
    const zenItem = items.find((item) => item.path.endsWith('> Zen mode'))
    expect(zenItem).toBeDefined()
    expect(zenItem?.accelerator).toBeUndefined()
    expect(items.filter((item) => item.accelerator?.includes(' '))).toEqual([])
  })
})

describe('2. a first key that runs nothing of its own', () => {
  const row = (label: string): string =>
    evalIn(`[...document.querySelectorAll('.row')].find((row) => row.querySelector('b')?.textContent === ${JSON.stringify(label)})?.textContent ?? ''`)

  it('records ⌘J then L in Settings as one shortcut', async () => {
    press('Mod+,')
    await until(settingsOpen, (isOpen) => isOpen)
    ok(dir, 'click', 'label=Add a shortcut for Zen mode')
    press('Mod+J')
    await until(() => row('Zen mode'), (text) => text.includes(shown('⌘J', 'Ctrl+J')))
    press('L')
    await until(keybindings, (bound) => (bound['zen-mode'] ?? []).includes('Mod+J L'))
    expect(row('Zen mode')).toContain(shown('⌘J L', 'Ctrl+J L'))
  })

  it('keeps one key when Enter follows the first', async () => {
    ok(dir, 'click', 'label=Add a shortcut for Split the editor down')
    press('Mod+Alt+J', 'Enter')
    await until(keybindings, (bound) => (bound['split-down'] ?? []).join() === 'Mod+Alt+J')
  })

  it('flags a pair after ⌘K whose second key has no ⌘, since the palette would take it as typing', async () => {
    ok(dir, 'click', 'label=Add a shortcut for Split the editor down')
    press('Mod+K', 'Z')
    await until(keybindings, (bound) => (bound['split-down'] ?? []).includes('Mod+K Z'))
    expect(row('Split the editor down')).toContain('can’t be pressed')
    ok(dir, 'call', 'updateSettings', JSON.stringify({ keybindings: { 'zen-mode': keybindings()['zen-mode'] } }))
    press('Escape')
    await until(settingsOpen, (isOpen) => !isOpen)
  })

  it('waits after ⌘J and says so, then runs zen mode on L without typing it', async () => {
    await open('A.md')
    ok(dir, 'click', 'has=alpha')
    press('End', 'Mod+J')
    await until(chordNote, (text) => text.includes('Waiting'))
    expect(chordNote()).toContain(shown('⌘J', 'Ctrl+J'))
    press('L')
    await until(zen, (on) => on)
    expect(chordNote()).toBe('')
    expect(content()).toBe('alpha more\n')
    press('Escape', 'Escape')
    await until(zen, (on) => !on)
  })

  it('takes a second key that finishes nothing, says so, and types nothing', async () => {
    press('Mod+J', 'X')
    await until(chordNote, (text) => text.includes('not a shortcut'))
    expect(chordNote()).toBe(`${shown('⌘J X', 'Ctrl+J X')} is not a shortcut.`)
    await settle(300)
    expect(content()).toBe('alpha more\n')
  })

  it('cancels on Escape, and the next key is the editor’s again', async () => {
    press('Mod+J', 'Escape')
    await until(chordNote, (text) => !text.includes('Waiting'))
    ok(dir, 'type', 'z')
    await until(content, (text) => text === 'alpha morez\n')
  })
})

describe('3. the vault’s settings read again between the two keys', () => {
  it('keeps ⌘K waiting through a change that rebinds nothing, so ⌘K ⌘⇧Enter still pins the tab', async () => {
    await open('B.md')
    await openPalette()
    writeVault(vault, { '.stone/settings.json': '{ "inboxFolder": "Vault inbox" }\n' })
    await until(() => ok(dir, 'state', 'settings').settings?.inboxFolder as string, (folder) => folder === 'Vault inbox', 8000)
    press('Mod+Shift+Enter')
    await until(() => panes()[0].tabs.find((tab) => tab.relPath === 'B.md')?.pinned ?? false, (pinned) => pinned)
    expect(paletteOpen()).toBe(false)
  })
})
