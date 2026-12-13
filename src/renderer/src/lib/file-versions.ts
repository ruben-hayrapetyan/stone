import { nameKey } from '@shared/link-index'

const STONE_FILE = /^stone-file:\/\//

/**
 * How many times each file has changed on disk since Stone started, by its name. The page keeps a picture it has
 * loaded, by its address, for as long as it runs, so one saved over under the same name showed the old picture until
 * Stone was started again (decision 460). A picture's address carries the count, as Obsidian's carries the file's
 * time. Counted by name, in any case, since a picture named alone may be any file of that name.
 */
export class FileVersions {
  private readonly versions = new Map<string, number>()

  bump(relPath: string): void {
    const key = keyOf(relPath)
    this.versions.set(key, (this.versions.get(key) ?? 0) + 1)
  }

  /** `url`, a `stone-file:` address for `file`, with the count once the file has changed; any other left as it is. */
  url(url: string, file: string): string {
    const version = this.versions.get(keyOf(file))
    if (!version || !STONE_FILE.test(url)) return url
    return `${url}${url.includes('?') ? '&' : '?'}v=${version}`
  }
}

function keyOf(path: string): string {
  return nameKey(path.slice(path.lastIndexOf('/') + 1))
}
