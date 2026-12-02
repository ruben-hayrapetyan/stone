/** The vaults opened last, for File → Open Recent, the palette and the start screen. */

export const RECENT_VAULTS = 10

const clean = (folder: string): string => (folder.length > 1 ? folder.replace(/[\\/]+$/, '') : folder)

export function rememberVault(list: string[], folder: string): string[] {
  const path = clean(folder)
  return [path, ...list.filter((one) => clean(one) !== path)].slice(0, RECENT_VAULTS)
}

export function forgetVault(list: string[], folder: string): string[] {
  const path = clean(folder)
  return list.filter((one) => clean(one) !== path)
}

export interface VaultLabel {
  path: string
  name: string
  /** The folder it sits in. */
  where: string
}

export function vaultLabels(list: string[]): VaultLabel[] {
  return list.map((path) => {
    const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
    const name = path.slice(cut + 1) || path
    return { path, name, where: cut > 0 ? path.slice(0, cut) : cut === 0 && path.length > 1 ? path[0] : '' }
  })
}
