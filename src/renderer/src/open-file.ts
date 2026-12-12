import { isBareName, resolveAssetPath } from '@shared/attachments'

/**
 * Opens a vault file a link names in the system's app, as its card opens it (PROGRESS.md decision 371). The path is
 * read as an embed's is: a name alone anywhere in the vault, the attachments folder first, and a path from the vault's
 * root. Main refuses a kind Stone does not show and a file the vault does not have, and `fail` is given the message.
 */
export async function openVaultFile(
  target: string,
  attachmentsFolder: string,
  fail: (message: string) => void
): Promise<void> {
  await window.stone.attachments
    .open(resolveAssetPath(target, attachmentsFolder), isBareName(target))
    .catch((err: Error) => fail(err.message))
}
