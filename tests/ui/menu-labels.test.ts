/**
 * The menu bar names each command as the palette does at that moment (PROGRESS.md decision 142). Some names
 * say what a command will do now, "Leave zen mode" or "Pin this tab", and the menu took them only when the
 * key bindings, vim mode or theme changed, so it could offer to leave zen mode with zen off.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  // The settings file is there from the start: a new `.stone` folder would have the settings read again a
  // second later (decision 140), and that later read would hide what the second test looks for.
  writeVault(vault, { 'A.md': 'alpha\n', 'B.md': 'bravo\n', '.stone/settings.json': '{}\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const zen = (): boolean => evalIn("document.querySelector('.app').hasAttribute('data-zen')")

/** Which of a command's names the menu bar shows under one of its menus, or '' for neither. */
function menuShows(menu: string, ...names: string[]): string {
  const paths = (ok(dir, 'menu').items as Array<{ path: string }>).map((item) => item.path)
  return names.find((name) => paths.includes(`${menu} > ${name}`)) ?? ''
}

async function open(relPath: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
}

describe('the menu bar names a command as it stands now', () => {
  const zenNames = (): string => menuShows('View', 'Zen mode', 'Leave zen mode')

  // A zen test that fails part way leaves zen on, which would turn the next one's first toggle around.
  afterEach(async () => {
    if (!zen()) return
    ok(dir, 'run', 'zen-mode')
    await until(zen, (on) => !on)
  })

  it('says "Leave zen mode" while zen is on, and "Zen mode" once it is off', async () => {
    await until(zenNames, (name) => name === 'Zen mode')
    ok(dir, 'run', 'zen-mode')
    await until(zen, (on) => on)
    await until(zenNames, (name) => name === 'Leave zen mode')
    ok(dir, 'run', 'zen-mode')
    await until(zen, (on) => !on)
    await until(zenNames, (name) => name === 'Zen mode')
  })

  it('says "Zen mode" once zen is off, even when the settings were read again while it was on', async () => {
    ok(dir, 'run', 'zen-mode')
    await until(zen, (on) => on)
    fs.writeFileSync(path.join(vault, '.stone', 'settings.json'), '{ "inboxFolder": "Vault inbox" }\n')
    await until(() => ok(dir, 'state', 'settings').settings?.inboxFolder as string, (folder) => folder === 'Vault inbox', 8000)
    await until(zenNames, (name) => name === 'Leave zen mode')
    ok(dir, 'run', 'zen-mode')
    await until(zen, (on) => !on)
    await until(zenNames, (name) => name === 'Zen mode')
  })

  it('says "Unpin this tab" on a pinned tab, and "Pin this tab" on moving to one that is not', async () => {
    const pinNames = (): string => menuShows('File', 'Pin this tab', 'Unpin this tab')
    await open('A.md')
    ok(dir, 'run', 'pin-tab')
    await until(pinNames, (name) => name === 'Unpin this tab')
    await open('B.md')
    await until(pinNames, (name) => name === 'Pin this tab')
    await open('A.md')
    await until(pinNames, (name) => name === 'Unpin this tab')
    ok(dir, 'run', 'pin-tab')
    await until(pinNames, (name) => name === 'Pin this tab')
  })

  it('follows the status bar being shown or hidden', async () => {
    const statusNames = (): string => menuShows('View', 'Hide the status bar', 'Show the status bar')
    const before = await until(statusNames, (name) => name !== '')
    const other = before === 'Hide the status bar' ? 'Show the status bar' : 'Hide the status bar'
    ok(dir, 'run', 'toggle-status-bar')
    await until(statusNames, (name) => name === other)
    ok(dir, 'run', 'toggle-status-bar')
    await until(statusNames, (name) => name === before)
  })

  it('follows the open editors list being shown or hidden', async () => {
    const listNames = (): string => menuShows('View', 'Hide open editors', 'Show open editors')
    const before = await until(listNames, (name) => name !== '')
    const other = before === 'Hide open editors' ? 'Show open editors' : 'Hide open editors'
    ok(dir, 'run', 'open-editors')
    await until(listNames, (name) => name === other)
    ok(dir, 'run', 'open-editors')
    await until(listNames, (name) => name === before)
  })

  it('still shows a command’s key beside it', () => {
    const items = ok(dir, 'menu').items as Array<{ path: string; accelerator?: string }>
    expect(items.find((item) => item.path === 'File > Save this note')?.accelerator).toBe('CommandOrControl+S')
  })

  it('shows a key only against the command it runs, once a later command has taken it (decision 167)', async () => {
    const keyOf = (ending: string): string | undefined =>
      (ok(dir, 'menu').items as Array<{ path: string; accelerator?: string }>).find((item) => item.path.endsWith(ending))?.accelerator
    expect(keyOf('> Settings…')).toBe('CommandOrControl+,')
    ok(dir, 'call', 'updateSettings', JSON.stringify({ keybindings: { 'open-folder': ['Mod+,'] } }))
    await until(() => keyOf('File > Open folder…'), (key) => key === 'CommandOrControl+,')
    expect(keyOf('> Settings…')).toBeUndefined()
    ok(dir, 'call', 'updateSettings', JSON.stringify({ keybindings: {} }))
    await until(() => keyOf('> Settings…'), (key) => key === 'CommandOrControl+,')
  })
})

describe.skipIf(process.platform !== 'darwin')('the Window menu (decision 170)', () => {
  it('has no dead Window item inside it, the menu itself being the one macOS lists the windows in', () => {
    const paths = (ok(dir, 'menu').items as Array<{ path: string }>).map((item) => item.path)
    expect(paths.filter((path) => path.startsWith('Window > '))).not.toContain('Window > Window')
    expect(paths).toContain('Window > Bring All to Front')
  })
})

// macOS keeps the app and its menu bar when the last window closes; elsewhere the app quits with it.
describe.skipIf(process.platform !== 'darwin')('the menu with every window closed (decision 166)', () => {
  const settingsShown = (): boolean => ctl(dir, 'eval', "document.querySelector('[aria-label=\"Settings\"]') !== null").json?.value === true
  const closeTheWindow = async (): Promise<void> => {
    ok(dir, 'eval', 'setTimeout(() => window.close(), 50); true')
    await until(() => ctl(dir, 'eval', '1').code, (code) => code !== 0)
  }
  const asked = (): string[] => (ok(dir, 'dialogs').dialogs as Array<{ kind: string }>).map((entry) => entry.kind)

  it('opens a window for a command chosen then, and runs it there', async () => {
    await closeTheWindow()
    const before = asked().filter((kind) => kind === 'showOpenDialog').length
    ok(dir, 'menu', 'File > Open folder…')
    await until(() => asked().filter((kind) => kind === 'showOpenDialog').length, (count) => count === before + 1, 20_000)
  })

  it('shows Settings in a window with no vault open, as there is after reopening', async () => {
    const settings = (ok(dir, 'menu').items as Array<{ path: string }>).map((item) => item.path).find((path) => path.endsWith('> Settings…'))!
    await until(() => ctl(dir, 'eval', '1').code, (code) => code === 0, 20_000)
    ok(dir, 'menu', settings)
    await until(settingsShown, (shown) => shown, 10_000)
  })
})
