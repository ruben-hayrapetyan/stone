import { decodePath, hasExtension, joinPath, LINK_INSIDE } from './markdown-link'

/**
 * The `stone-file://` URL for a vault-relative path.
 *
 * Shared rather than owned by main because the editor has to build these
 * synchronously — an image decoration cannot wait on an IPC round trip while
 * the user is typing, and the format is fixed by the protocol handler anyway.
 */
export const STONE_PROTOCOL = 'stone-file'

const IMAGE_RE = /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i
const VIDEO_RE = /\.(mp4|webm|ogv|mov)$/i
const AUDIO_RE = /\.(mp3|wav|m4a|ogg|flac)$/i
const PDF_RE = /\.pdf$/i

/** The host segment that resolves a path against the watched library folders. */
export const DOC_HOST = 'doc'

export function toProtocolUrl(relPath: string): string {
  const encoded = relPath
    .replace(/^\/+/, '')
    .split('/')
    .map(encodeURIComponent)
    .join('/')
  return `${STONE_PROTOCOL}://vault/${encoded}`
}

/**
 * The URL for a library document, which is an absolute path outside the vault.
 *
 * Main re-checks it against the watched folders on every request — this only
 * builds the URL, it does not grant anything.
 */
export function toDocumentUrl(absPath: string): string {
  const encoded = absPath
    .split(/[\\/]/)
    .filter(Boolean)
    .map(encodeURIComponent)
    .join('/')
  return `${STONE_PROTOCOL}://${DOC_HOST}/${encoded}`
}

/** True for anything that is already a URL and must be left alone. */
export function isExternalUrl(value: string): boolean {
  return /^[a-z][a-z0-9+.-]*:/i.test(value)
}

export type EmbedKind = 'image' | 'video' | 'audio' | 'pdf' | 'note' | 'file'

export function embedKind(target: string): EmbedKind {
  const clean = target.split(/[?#]/)[0]
  if (IMAGE_RE.test(clean)) return 'image'
  if (VIDEO_RE.test(clean)) return 'video'
  if (AUDIO_RE.test(clean)) return 'audio'
  if (PDF_RE.test(clean)) return 'pdf'
  // A name with digits alone after its last dot was embedded as a file, and a link to such a note that did not exist
  // was never flagged (decision 229).
  if (/\.md$/i.test(clean) || !hasExtension(clean)) return 'note'
  return 'file'
}

/** Whether a file is a picture, a film, a sound or a PDF, the kinds Stone shows and a link opens (decision 371). */
export function isShownKind(name: string): boolean {
  const kind = embedKind(name)
  return kind !== 'note' && kind !== 'file'
}

/**
 * Why Stone will not hand a vault file to the system's app, or null when it will: a picture, a film, a sound or a
 * PDF, the kinds it shows. A card a note or a canvas holds handed it any file, so a vault synced in from elsewhere
 * could launch a script or a program with a click (decision 369).
 */
export function openRefusal(relPath: string): string | null {
  if (isShownKind(relPath)) return null
  return `Stone opens pictures, films, sounds and PDFs, and not "${relPath.slice(relPath.lastIndexOf('/') + 1)}".`
}

/**
 * What following a link to no note says in place of making one, when the name is a canvas's: `[[Board.canvas]]` made
 * a note called "Board.canvas" (decision 323). A picture, a film, a sound or a PDF opens instead (decision 371). Null
 * for a name a note may have; `Node.js` or `report.docx` can't be told from one without asking the disk, so they
 * still make the note.
 */
export function fileNotNote(name: string): string | null {
  if (!/\.canvas$/i.test(name)) return null
  return `"${name.slice(name.lastIndexOf('/') + 1)}" is a canvas, not a note: open it from the canvas view.`
}

/**
 * The vault-relative path an embed target names.
 *
 * A bare filename means the attachments folder — that is where paste and drop
 * put things, so `![[screenshot.png]]` has to find them there. Anything with a
 * slash is taken from the vault root, and a leading slash says so explicitly.
 */
export function resolveAssetPath(target: string, attachmentsFolder: string): string {
  const clean = target.trim()
  if (clean.startsWith('/')) return clean.slice(1)
  if (clean.includes('/')) return clean
  return `${attachmentsFolder}/${clean}`
}

/**
 * The on-disk path an embed target names.
 *
 * Markdown link targets are percent-encoded — `saveAttachment` writes them that
 * way, because a filename with a space in it is the normal case. Decoding here
 * means every consumer works in real path segments and encodes once, on the way
 * back out; a path decoded twice or encoded twice is a file that is not found.
 */
export function assetPathOf(target: string, attachmentsFolder: string): string {
  // A stray `%` is not an escape, and is taken as written, as a link's is (decision 483).
  return decodePath(resolveAssetPath(target.trim(), attachmentsFolder))
}

/**
 * Whether an embed names its file by name alone, `![[pic.png]]`. Such a name is looked for in the attachments folder
 * and then anywhere in the vault, as Obsidian finds it (decision 370); a path, `Pics/pic.png`, means that path.
 */
export function isBareName(target: string): boolean {
  const clean = target.trim()
  return !isExternalUrl(clean) && !clean.includes('/')
}

/** The query that tells main a file was named alone, so it looks further than the attachments folder. */
export const BY_NAME = 'by-name'
/** The second place a file is looked for, when the first holds nothing (decision 484). */
export const OR_ELSE = 'or'

/** Where an embed's file is looked for. */
export interface AssetPlace {
  /** The vault path looked at first. */
  path: string
  /** A file named alone, looked for anywhere in the vault when not in the attachments folder (decision 370). */
  byName: boolean
  /** The vault path looked at when the first holds nothing. */
  orElse: string | null
}

/**
 * Where an embed's file is looked for. A markdown picture's path is read from its note's folder, `from`, as
 * CommonMark and Obsidian read it, and then from the vault's root, where a hand-written `Attachments/pic.png` may
 * mean it; `![](../Images/pic.png)` was read from the root alone, where it climbed out and was refused (decision
 * 484). A wikilink embed's, with `from` null, is read from the root, as Obsidian reads it.
 */
export function assetPlace(target: string, attachmentsFolder: string, from: string | null): AssetPlace {
  const clean = target.trim()
  const fromRoot: AssetPlace = { path: assetPathOf(clean, attachmentsFolder), byName: isBareName(clean), orElse: null }
  if (!from || fromRoot.byName || clean.startsWith('/')) return fromRoot
  const written = decodePath(clean)
  const beside = joinPath(from, written)
  if (beside === null) return fromRoot
  // Null when the path climbs out of the vault from its root, as `../Images/pic.png` does.
  return { path: beside, byName: false, orElse: joinPath('', written) }
}

/** The `stone-file://` URL for an embed's vault path, marked when the embed named its file alone. */
export function vaultFileUrl(relPath: string, byName: boolean, orElse: string | null = null): string {
  const marks = [byName ? BY_NAME : '', orElse === null ? '' : `${OR_ELSE}=${encodeURIComponent(orElse)}`]
  const query = marks.filter(Boolean).join('&')
  return query ? `${toProtocolUrl(relPath)}?${query}` : toProtocolUrl(relPath)
}

/** Resolve an embed to a URL the renderer is allowed to load. */
export function resolveAssetUrl(spec: EmbedSpec, attachmentsFolder: string): string {
  const clean = spec.target.trim()
  if (isExternalUrl(clean)) return clean
  const place = assetPlace(clean, attachmentsFolder, spec.from)
  return vaultFileUrl(place.path, place.byName, place.orElse)
}

/** `300` or `300x200` in the alias slot is a size, not a caption. */
const SIZE_RE = /^(\d+)(?:\s*[x×]\s*(\d+))?$/

/**
 * Split an alias into its caption and its size.
 *
 * The size is the last `|`-separated piece when it looks like one, so both
 * `![[a.png|300]]` and `![[a.png|A caption|300]]` work and a caption that
 * happens to contain a pipe is not mistaken for a measurement.
 */
function splitAlias(alias: string): { label: string; width: number | null; height: number | null } {
  const parts = alias.split('|')
  const last = parts[parts.length - 1].trim()
  const size = SIZE_RE.exec(last)
  if (!size) return { label: alias.trim(), width: null, height: null }
  parts.pop()
  return {
    label: parts.join('|').trim(),
    width: Number(size[1]),
    height: size[2] ? Number(size[2]) : null
  }
}

export interface EmbedSpec {
  /** The target with any `#fragment` stripped — except on a note, where the
   * heading is part of what is being embedded. */
  target: string
  kind: EmbedKind
  /** `![[report.pdf#page=4]]`, defaulting to the first page. */
  page: number
  width: number | null
  height: number | null
  /** What to show as alt text or a caption; never the size. */
  label: string
  /** The folder of the note a markdown picture is in, its path read from there; null for a wikilink embed (484). */
  from: string | null
}

/**
 * Read an embed's target and alias into everything the widgets need.
 *
 * Both syntaxes end up here — `![[a.png|300]]` and `![300](a.png)` — because
 * the sizing and page rules should not differ by which one the user typed.
 */
export function parseEmbed(rawTarget: string, rawAlias?: string, from: string | null = null): EmbedSpec {
  let target = rawTarget.trim()
  const kind = embedKind(target)

  const { label, width, height } = splitAlias(rawAlias ?? '')

  let page = 1
  // A note embed keeps its `#heading`: the fragment names the part being
  // transcluded, and cutting it off would silently embed the whole page.
  if (kind !== 'note') {
    const hash = target.indexOf('#')
    if (hash !== -1) {
      const found = /^page=(\d+)$/i.exec(target.slice(hash + 1))
      if (found) page = Math.max(1, Number(found[1]))
      target = target.slice(0, hash)
    }
  }

  return { target, kind, page, width, height, label: label || target, from }
}

/**
 * A block embed on its own line, split so its alias can be replaced.
 *
 * Resizing writes back into the document — the picture on screen and the text
 * in the file must not disagree — and that means editing the one piece of
 * syntax that holds the size while leaving the target, the caption and the page
 * fragment exactly as the user typed them.
 */
const WIKI_EMBED_LINE = /^(\s*!\[\[)([^\]|]+)(?:\|([^\]]*))?(\]\]\s*)$/
// A path may hold balanced brackets, `pic%20(1).png`, as CommonMark reads it (decision 199).
const MD_EMBED_LINE = new RegExp(String.raw`^(\s*!\[)([^\]]*)(\]\(${LINK_INSIDE}\)\s*)$`)

/** Put `width` into an alias, replacing any size already in it. */
function aliasWithWidth(alias: string, width: number | null): string {
  const { label } = splitAlias(alias)
  if (width === null) return label
  return label ? `${label}|${width}` : String(width)
}

/**
 * The same line with the embed resized to `width`, or null if the line is not a
 * block embed. Pass null for `width` to go back to the picture's own size.
 */
export function withEmbedWidth(lineText: string, width: number | null): string | null {
  const wiki = WIKI_EMBED_LINE.exec(lineText)
  if (wiki) {
    const alias = aliasWithWidth(wiki[3] ?? '', width)
    return `${wiki[1]}${wiki[2]}${alias ? `|${alias}` : ''}${wiki[4]}`
  }

  const md = MD_EMBED_LINE.exec(lineText)
  if (md) return `${md[1]}${aliasWithWidth(md[2], width)}${md[3]}`

  return null
}
