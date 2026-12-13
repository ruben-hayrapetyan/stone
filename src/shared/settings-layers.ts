/**
 * Settings for one vault, as VS Code's workspace settings: a vault's
 * `.stone/settings.json` sets the keys about its own folders, notes and code,
 * and wins over the app's settings for that vault. Everything else, such as
 * the theme or the keys, belongs to the app.
 *
 * Nothing that names a program to run is a vault key. A vault can be someone
 * else's folder, and consent to run code is asked once per machine: a vault
 * that could set its own runner command, or switch on a plugin it ships in
 * `.stone/plugins`, would run its program when the folder was opened or the
 * next block was run, with nothing on screen to say so.
 *
 * Nor are library folders: they are paths on this computer, and a folder in copy mode has its files copied into the
 * vault at each scan, so a shared vault naming one could have this computer's files synced to its owner (478).
 */

export const VAULT_KEYS = [
  'inboxFolder',
  'attachmentsFolder',
  'templateFolder',
  'clipFolder',
  'themeFolder',
  'favorites',
  'savedViews',
  'codeNotebook',
  'codeRunTimeout',
  'snippets'
] as const

type Values = Record<string, unknown>

const kindOf = (value: unknown): string => (Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value)

/** The vault keys the file sets with the same kind of value as the app's, and the keys it set that are not used. */
export function parseVaultSettings(raw: string, app: Values): { values: Values; ignored: string[] } {
  if (raw.trim() === '') return { values: {}, ignored: [] }
  const parsed: unknown = JSON.parse(raw)
  if (kindOf(parsed) !== 'object') throw new Error('A vault’s settings file should hold one object, like {"inboxFolder": "Inbox"}.')
  const values: Values = {}
  const ignored: string[] = []
  for (const [key, value] of Object.entries(parsed as Values)) {
    const known = (VAULT_KEYS as readonly string[]).includes(key) && kindOf(value) === kindOf(app[key])
    if (known) values[key] = value
    else ignored.push(key)
  }
  return { values, ignored }
}

export function layered<T extends object>(app: T, vault: Values): T {
  return { ...app, ...vault } as T
}

/** Keys that name this vault's own notes, so they are never the app's: there they showed in every vault. */
const ALWAYS_VAULT = ['favorites']

/** Where each changed key is written: the vault's file when it already sets the key, the app's otherwise. */
export function splitPatch(patch: Values, vault: Values): { app: Values; vault: Values } {
  const toApp: Values = {}
  const toVault: Values = {}
  for (const [key, value] of Object.entries(patch)) {
    if (key in vault || ALWAYS_VAULT.includes(key)) toVault[key] = value
    else toApp[key] = value
  }
  return { app: toApp, vault: toVault }
}
