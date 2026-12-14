import path from 'node:path'
import { resolveAssetPath } from '@shared/attachments'
import { LINK_INSIDE, decodePath, linkDestination, markdownPath } from '@shared/markdown-link'

/**
 * The links of an imported note to the files that came with it. An export keeps a page's pictures and files beside
 * it, a Notion page's in a folder named like the page; the import copies them into the attachments folder, and a
 * note's link to one, written from the note's folder in the export, then led nowhere (decision 340).
 */

// A link or a picture, its address bare or in angle brackets, with a title or none, as Stone reads one (decision 292).
// The address had ended at its first `)` and could not be in angle brackets or have a title, so such pictures stayed
// pointed into the export (third audit, import 6 and 8).
const LINK_RE = new RegExp(String.raw`(!?\[[^\]\n]*\]\()(${LINK_INSIDE})\)`, 'g')

/**
 * The note's links to files that came with it, each pointed at where the import put the file, from the vault's root
 * as Stone writes its own. `noteDir` is the note's folder within the export, and `placed` gives each file's place
 * in the vault by its path within the export.
 */
export function relinkAssets(body: string, noteDir: string, placed: ReadonlyMap<string, string>): string {
  return body.replace(LINK_RE, (whole: string, opening: string, inside: string) => {
    const { href, title } = linkDestination(inside)
    const written = decodePath(href)
    if (/^[a-z][a-z0-9+.-]*:/i.test(written) || written.startsWith('/')) return whole
    const put = placed.get(path.posix.join(noteDir, written))
    return put === undefined ? whole : `${opening}${markdownPath(put)}${title})`
  })
}

const EMBED_RE = /!\[\[([^\]|#^\n]+)([#^|][^\]\n]*)?\]\]/g

/**
 * The note's embeds of files that came with it, `![[pic.png]]`, each pointed at where the import put the file when
 * Stone would read it as another. Stone reads a bare name from its attachments folder and a path from the vault's
 * root, so a picture renamed on the way in showed the vault's own, and `![[a/pic.png]]` named a folder the import
 * did not keep (decision 348). A link to a file, without the `!`, is left as it is.
 */
export function relinkEmbeds(
  body: string,
  noteDir: string,
  placed: ReadonlyMap<string, string>,
  attachmentsFolder: string
): string {
  return body.replace(EMBED_RE, (whole: string, target: string, rest: string | undefined) => {
    const put = cameAs(target.trim(), noteDir, placed)
    if (put === undefined || resolveAssetPath(target, attachmentsFolder) === put) return whole
    return `![[${put.includes('/') ? put : `/${put}`}${rest ?? ''}]]`
  })
}

/**
 * Where the file an embed names went, as Obsidian finds it in the export: a path from the export's root, or from the
 * note's folder when it starts with `./` or `../`; a bare name in the note's folder, then anywhere, the first by path.
 */
function cameAs(target: string, noteDir: string, placed: ReadonlyMap<string, string>): string | undefined {
  if (/^\.\.?\//.test(target)) return placed.get(path.posix.join(noteDir, target))
  if (target.includes('/')) return placed.get(path.posix.normalize(target))
  const beside = placed.get(path.posix.join(noteDir, target))
  if (beside !== undefined) return beside
  const elsewhere = [...placed.keys()].filter((from) => path.posix.basename(from) === target).sort()[0]
  return elsewhere === undefined ? undefined : placed.get(elsewhere)
}
