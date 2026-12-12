import path from 'node:path'
import { decodePath, markdownPath } from '@shared/markdown-link'

/**
 * The links of an imported note to the files that came with it. An export keeps a page's pictures and files beside
 * it, a Notion page's in a folder named like the page; the import copies them into the attachments folder, and a
 * note's link to one, written from the note's folder in the export, then led nowhere (decision 340).
 */

// A link or a picture, its address written without angle brackets or a title.
const LINK_RE = /(!?\[[^\]\n]*\]\()([^)\s]+)\)/g

/**
 * The note's links to files that came with it, each pointed at where the import put the file, from the vault's root
 * as Stone writes its own. `noteDir` is the note's folder within the export, and `placed` gives each file's place
 * in the vault by its path within the export.
 */
export function relinkAssets(body: string, noteDir: string, placed: ReadonlyMap<string, string>): string {
  return body.replace(LINK_RE, (whole: string, opening: string, address: string) => {
    const written = decodePath(address)
    if (written === null || /^[a-z][a-z0-9+.-]*:/i.test(written) || written.startsWith('/')) return whole
    const put = placed.get(path.posix.join(noteDir, written))
    return put === undefined ? whole : `${opening}${markdownPath(put)})`
  })
}
