import { create } from 'zustand'
import type { VAULT_KEYS } from '@shared/settings-layers'

/**
 * The settings this vault's own file sets (decision 172). A change to one is written to that file, as VS Code
 * writes a workspace's settings to the workspace, and Settings gave no sign of it.
 */
const useVaultKeys = create<{ keys: string[] }>(() => ({ keys: [] }))

export function readVaultKeys(): void {
  void window.stone.settings.vaultKeys().then((keys) => useVaultKeys.setState({ keys }))
}

export function VaultSet({ setting }: { setting: (typeof VAULT_KEYS)[number] }) {
  const set = useVaultKeys((s) => s.keys.includes(setting))
  return set ? <span className="row__vault">Set in this vault’s .stone/settings.json, where a change is saved.</span> : null
}
