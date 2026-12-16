import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import chokidar, { type FSWatcher } from 'chokidar'
import type { Settings } from '@shared/types'
import {
  adoptOldLook,
  layered,
  lookFor,
  parseVaultSettings,
  splitLook,
  splitPatch,
  withLook
} from '@shared/settings-layers'
import { repairJson } from './settings-file'
import { withoutByteOrderMark } from '@shared/line-endings'
import { forgetVault, rememberVault } from '@shared/recent-vaults'
import { oneAtATime } from '@shared/one-at-a-time'
import { loadSettings, saveSettings, settingsProblem } from './settings'

/**
 * A vault's own settings in `.stone/settings.json`, laid over the app's as VS
 * Code lays a workspace's over the user's (`@shared/settings-layers`). The
 * file is read on each request: it is small, and edited by hand while Stone runs.
 */

export function vaultSettingsFile(vaultPath: string): string {
  return path.join(vaultPath, '.stone', 'settings.json')
}

/** The file's text with comments and stray commas taken out, which a hand-edited settings.json has (decision 162). */
async function readRaw(vaultPath: string): Promise<string> {
  try {
    return repairJson(withoutByteOrderMark(await fs.readFile(vaultSettingsFile(vaultPath), 'utf8')))
  } catch {
    return ''
  }
}

/** The vault's values, and what was wrong with its file, if anything. */
export async function readVaultSettings(vaultPath: string): Promise<{ values: Record<string, unknown>; problem: string | null }> {
  const app = await loadSettings()
  try {
    const { values, ignored } = parseVaultSettings(await readRaw(vaultPath), app as unknown as Record<string, unknown>)
    return { values, problem: ignored.length ? `The vault’s settings.json sets ${ignored.join(', ')}, which a vault can’t set or set that way; they are ignored.` : null }
  } catch (error) {
    return { values: {}, problem: `The vault’s settings.json can’t be read (${(error as Error).message}); Stone is using the app’s settings for this vault.` }
  }
}

/** Everything the vault's file says, the keys Stone does not use included, so a save keeps them. */
async function wholeFile(vaultPath: string): Promise<Record<string, unknown>> {
  const raw = await readRaw(vaultPath)
  if (!raw.trim()) return {}
  try {
    return JSON.parse(raw) as Record<string, unknown>
  } catch (error) {
    throw new Error(`The vault’s settings.json can’t be read (${(error as Error).message}), so Stone won’t overwrite it. Fix or delete the file, then try again.`)
  }
}

export async function settingsFor(vaultPath: string | null): Promise<Settings> {
  const app = await loadSettings()
  if (!vaultPath) return app
  const moved = adoptOldLook(app, vaultPath)
  const settings = moved ? await saveSettings(moved) : app
  const own = (await readVaultSettings(vaultPath)).values
  return layered({ ...settings, ...lookFor(settings.vaultLooks, vaultPath) }, own)
}

// One change at a time: the settings dialog saves a field on every key, and changes made at once shared one temporary
// file, so all but one failed, and each built on the file as it was before the others (decision 469).
const inTurn = oneAtATime()

/** Write a change to wherever each key lives, and return the settings as the window sees them. */
export function saveSettingsFor(vaultPath: string | null, patch: Partial<Settings>): Promise<Settings> {
  return inTurn(() => writeSettingsFor(vaultPath, patch))
}

async function writeSettingsFor(vaultPath: string | null, patch: Partial<Settings>): Promise<Settings> {
  if (!vaultPath) return saveSettings(patch)
  const { look, rest } = splitLook(patch)
  if (look) await saveSettings({ vaultLooks: withLook((await settingsFor(vaultPath)).vaultLooks, vaultPath, look) })
  const current = (await readVaultSettings(vaultPath)).values
  const { app, vault } = splitPatch(rest, current)
  if (Object.keys(app).length) await saveSettings(app as Partial<Settings>)
  if (Object.keys(vault).length) {
    const file = vaultSettingsFile(vaultPath)
    const whole = await wholeFile(vaultPath)
    const tmp = `${file}.tmp`
    // Favourites always live in the vault (decision 122), so the first one may come before any `.stone` folder.
    await fs.mkdir(path.dirname(file), { recursive: true })
    await fs.writeFile(tmp, `${JSON.stringify({ ...whole, ...vault }, null, 2)}\n`, 'utf8')
    await fs.rename(tmp, file)
  }
  return settingsFor(vaultPath)
}

const watchers = new Map<string, FSWatcher>()

/** How long after a `.stone` folder appears its files are read again; see `watchStoneFiles`. */
const SECOND_LOOK_MS = 1000

/** Who hears that a vault's own settings or comments file was written, created or removed. */
export interface StoneFileListeners {
  settings: (vaultPath: string) => void
  comments: (vaultPath: string) => void
}

/**
 * Watch a vault's `.stone/settings.json` and `.stone/comments.json`. Comments are kept in the vault so they travel
 * with it, and an open Comments panel did not show those a sync or another window wrote until another note was
 * opened (decision 472).
 */
export function watchStoneFiles(vaultPath: string, heard: StoneFileListeners): void {
  if (watchers.has(vaultPath)) return
  const files = new Map([
    [path.resolve(vaultSettingsFile(vaultPath)), heard.settings],
    [path.resolve(vaultPath, '.stone', 'comments.json'), heard.comments]
  ])
  const stoneFolder = path.resolve(vaultPath, '.stone')
  // The vault and its `.stone` folder are watched too, and nothing else in them:
  // a file in a folder that does not exist yet is not something a watcher can see arrive.
  const watched = new Set([path.resolve(vaultPath), stoneFolder, ...files.keys()])
  const watcher = chokidar.watch(vaultPath, {
    ignoreInitial: true,
    depth: 1,
    ignored: (candidate: string) => !watched.has(path.resolve(candidate)),
    awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 40 }
  })
  watcher.on('all', (event, changedPath) => {
    const at = path.resolve(changedPath)
    files.get(at)?.(vaultPath)
    // chokidar reads a new folder before it starts watching it, so a file written between the two is never
    // reported (decision 140). By a second later it is watching, and a second look finds the file. A folder
    // made for snapshots has none, and a read for nothing would drop a first key waiting for its second (143).
    if (event === 'addDir' && at === stoneFolder) {
      setTimeout(() => {
        if (watchers.get(vaultPath) !== watcher) return
        for (const [file, listener] of files) if (existsSync(file)) listener(vaultPath)
      }, SECOND_LOOK_MS)
    }
  })
  watchers.set(vaultPath, watcher)
}

/**
 * Stops watching every vault but `vaultPaths`, the ones a window has open. A vault switched away from was watched
 * until Stone quit, and a write to its settings still had each window read them again (decision 695).
 */
export function watchOnly(vaultPaths: string[]): void {
  for (const [vaultPath, watcher] of watchers) {
    if (vaultPaths.includes(vaultPath)) continue
    watchers.delete(vaultPath)
    void watcher.close()
  }
}

export async function rememberOpenedVault(vaultPath: string): Promise<void> {
  const settings = await loadSettings()
  // Saving now would rewrite a settings.json Stone read around a mistake in,
  // before the window has said where the mistake was.
  if (settingsProblem()) return
  try {
    await saveSettings({ recentVaults: rememberVault(settings.recentVaults, vaultPath) })
  } catch {
    // An unreadable settings.json is not overwritten, and the list waits for it to be fixed.
  }
}

export async function forgetRecentVault(vaultPath: string): Promise<string[]> {
  const settings = await loadSettings()
  const recentVaults = forgetVault(settings.recentVaults, vaultPath)
  await saveSettings({ recentVaults })
  return recentVaults
}
