/**
 * A settings file edited by hand shows in the window as soon as it is saved (PROGRESS.md decision 628, the fourth
 * audit's settings-keys 2). The new values reached the store, and Settings showed them, but the window kept its theme,
 * its text size, its vault theme and its snippets until a relaunch or a change made in Settings, as only those drew
 * them. VS Code applies an edit to settings.json as soon as the file is saved.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const settingsFile = path.join(dir, 'user-data', 'settings.json')

beforeAll(() => {
  writeVault(vault, {
    'Top.md': '# Top\n',
    'Themes/zinc.css': ':root { --zinc-loaded: yes; }\n',
    'Snippets/wide.css': ':root { --wide-loaded: yes; }\n'
  })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ theme: 'light', editorFontSize: 16 }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const variable = (name: string): string =>
  evalIn<string>(`getComputedStyle(document.documentElement).getPropertyValue('${name}').trim()`)
/** Change some settings in the file, as a hand edit does, keeping the rest. */
function editByHand(patch: Record<string, unknown>): void {
  const now = JSON.parse(fs.readFileSync(settingsFile, 'utf8')) as Record<string, unknown>
  fs.writeFileSync(settingsFile, JSON.stringify({ ...now, ...patch }, null, 2))
}

describe('a settings file edited by hand (decision 628)', () => {
  it('changes the theme and the text size on screen', async () => {
    await until(() => evalIn<string>('document.documentElement.dataset.theme ?? ""'), (theme) => theme === 'light')
    editByHand({ theme: 'contrast-light', editorFontSize: 22 })
    const root = 'document.documentElement'
    const shown = (): string => evalIn(`${root}.dataset.theme + ' ' + ${root}.style.getPropertyValue('--editor-size')`)
    await until(shown, (now) => now === 'contrast-light 22px', 8000)
  })

  it('puts in the vault theme and snippets it names, and takes them out again', async () => {
    editByHand({ activeTheme: 'Themes/zinc.css', cssSnippets: ['Snippets/wide.css'] })
    const both = (): string => `${variable('--zinc-loaded')} ${variable('--wide-loaded')}`
    await until(both, (now) => now === 'yes yes', 8000)
    // Each vault's look is kept under its path since decision 637, where one named at the top went.
    editByHand({ vaultLooks: { [vault]: { activeTheme: null, cssSnippets: [] } } })
    await until(both, (now) => now === ' ', 8000)
    expect(both()).toBe(' ')
  })
})
