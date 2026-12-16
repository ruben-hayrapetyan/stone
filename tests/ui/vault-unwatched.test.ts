/**
 * A vault a window has switched away from is no longer watched (PROGRESS.md decision 695, the fourth audit's
 * long-sessions 15). Every vault opened kept a watcher on its folder until Stone quit, and a write to the settings
 * of one left behind still sent the window `settings:changed`, which read them again. A vault is let go of too when
 * the last window that had it open closes.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const otherVault = path.join(dir, 'other-vault')

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const vaultOpen = (): string | undefined => ctl(dir, 'state', 'vaultPath').json?.vaultPath
/** Keeps, in the window driven, the vaults it is told have had their settings written. */
const listen = (): void => {
  evalIn('window.__heard = []; stone.settings.onChanged((change) => window.__heard.push(change.vaultPath)); 1')
}
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))
const heard = (): string[] => evalIn('window.__heard')
const writeSettings = (folder: string, settings: object): void => {
  mkdirSync(path.join(folder, '.stone'), { recursive: true })
  writeFileSync(path.join(folder, '.stone', 'settings.json'), JSON.stringify(settings))
}

beforeAll(async () => {
  writeVault(vault, { 'Left.md': '# Left\n' })
  writeVault(otherVault, { 'Kept.md': '# Kept\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openVault', JSON.stringify(otherVault))
  await until(vaultOpen, (open) => open === otherVault, 20_000)
  listen()
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a vault switched away from (decision 695)', () => {
  it('is no longer watched, while the vault open now is', async () => {
    writeSettings(vault, { inboxFolder: 'Left inbox' })
    writeSettings(otherVault, { inboxFolder: 'Kept inbox' })
    await until(heard, (paths) => paths.includes(otherVault), 10_000)
    await pause(1500)
    expect(heard()).not.toContain(vault)
  })

  it('is watched again in a window that opens it, and let go of when that window closes', async () => {
    ok(dir, 'run', 'new-window')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.welcome'))"), Boolean, 15_000)
    ok(dir, 'click', `css=.welcome__recent >> text=${path.basename(vault)}`)
    await until(vaultOpen, (open) => open === vault, 15_000)
    listen()
    writeSettings(vault, { inboxFolder: 'Opened again' })
    expect(await until(heard, (paths) => paths.includes(vault), 10_000).catch(heard)).toContain(vault)

    ctl(dir, 'eval', 'setTimeout(() => window.close(), 50)')
    await until(vaultOpen, (open) => open === otherVault, 15_000)
    evalIn('window.__heard = []; 1')
    writeSettings(vault, { inboxFolder: 'Closed' })
    writeSettings(otherVault, { inboxFolder: 'Kept again' })
    await until(heard, (paths) => paths.includes(otherVault), 10_000)
    await pause(1500)
    expect(heard()).not.toContain(vault)
  })
})
