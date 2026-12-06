/**
 * Why a vault folder can't be opened, in words for the person whose vault it
 * is (decision 119). A vault that had gone used to fall through to Welcome
 * without a word, and one Stone may not read opened as an empty vault.
 */
export function describeVaultProblem(vaultPath: string, code: string | undefined, message?: string): string {
  switch (code) {
    case 'ENOENT':
      return `The vault folder ${vaultPath} is gone. It may have been moved, renamed or deleted, or be on a drive that isn’t connected.`
    case 'ENOTDIR':
      return `${vaultPath} is a file, not a folder.`
    case 'EACCES':
    case 'EPERM':
      return `Stone isn’t allowed to read ${vaultPath}. Check the folder’s permissions, or give Stone access in System Settings › Privacy & Security › Files and Folders.`
    default:
      return `The vault at ${vaultPath} couldn’t be opened: ${message ?? 'unknown error'}.`
  }
}
