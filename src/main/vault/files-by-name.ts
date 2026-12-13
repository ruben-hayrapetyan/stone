import fs from 'node:fs/promises'
import path from 'node:path'
import { isIgnored } from './skip-list'

/**
 * Vault files found by their name alone, as `![[pic.png]]` names one (PROGRESS.md decision 370). Obsidian finds such
 * a name anywhere in the vault, and keeps pictures at the root or beside their notes; Stone looked in its attachments
 * folder only, so most pictures in a vault made there read "Missing".
 */

const depth = (relPath: string): number => relPath.split('/').length

/**
 * The file a name alone stands for, of the vault's files with that name: the one in the attachments folder, where
 * Stone puts what is pasted, or else the one nearest the vault's root, then the first by path.
 */
export function pickNamed(paths: string[], attachmentsFolder: string): string | null {
  const attached = paths.find((relPath) => path.posix.dirname(relPath) === attachmentsFolder)
  if (attached) return attached
  return [...paths].sort((a, b) => depth(a) - depth(b) || a.localeCompare(b))[0] ?? null
}

/** Every file in a folder of the vault and the folders under it, by vault path, leaving out those Stone passes over. */
export async function walkFiles(vaultPath: string, folder: string): Promise<string[]> {
  const files: string[] = []
  for (const entry of await fs.readdir(path.join(vaultPath, ...folder.split('/')), { withFileTypes: true })) {
    if (isIgnored(entry.name)) continue
    const relPath = folder ? `${folder}/${entry.name}` : entry.name
    if (entry.isDirectory()) files.push(...(await walkFiles(vaultPath, relPath)))
    else files.push(relPath)
  }
  return files
}

/** Every file in the vault under its lower-cased name. */
async function readNames(vaultPath: string): Promise<Map<string, string[]>> {
  const names = new Map<string, string[]>()
  for (const relPath of await walkFiles(vaultPath, '')) {
    const name = path.posix.basename(relPath).toLowerCase()
    names.set(name, [...(names.get(name) ?? []), relPath])
  }
  return names
}

/** The vault's files by name, read when first asked for and again after `forget`, which the watcher calls. */
export class FilesByName {
  private vaultPath: string | null = null
  private names: Map<string, string[]> | null = null

  forget(): void {
    this.names = null
  }

  async find(vaultPath: string, name: string, attachmentsFolder: string): Promise<string | null> {
    if (!this.names || this.vaultPath !== vaultPath) {
      this.names = await readNames(vaultPath)
      this.vaultPath = vaultPath
    }
    return pickNamed(this.names.get(name.toLowerCase()) ?? [], attachmentsFolder)
  }
}
