import crypto from 'node:crypto'
import { markdownPath } from '@shared/markdown-link'
import { decodeEntities } from './html-entities'

/**
 * An Evernote note's pictures and files. An export holds each as a `<resource>` beside the note's content, its
 * bytes in base64, and the content shows it with an `<en-media>` naming it by the MD5 of those bytes. The import
 * read neither, so every picture and attachment was left behind without a word (decision 341).
 */

export interface EnexResource {
  hash: string
  mime: string
  fileName: string | null
  data: Buffer
}

/** Where the import put a resource, and what it is. */
export interface PlacedMedia {
  relPath: string
  mime: string
  name: string
}

// The kinds whose name is not their extension. Any other kind named plainly, `audio/amr` or `image/png`, is its own
// extension; Evernote keeps a voice memo or a Word document without a name, and its file had come in without one, so
// a link to it did nothing (third audit, import 17).
const EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/svg+xml': '.svg',
  'audio/x-m4a': '.m4a',
  'audio/mp4': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/x-wav': '.wav',
  'video/quicktime': '.mov',
  'text/plain': '.txt',
  'application/msword': '.doc',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx'
}

/** The extension for a kind of file, or none for a kind no extension names. */
function extensionOf(mime: string): string {
  const kind = mime.toLowerCase()
  const plain = /^[a-z]+\/([a-z0-9]+)$/.exec(kind)?.[1]
  return EXTENSIONS[kind] ?? (plain ? `.${plain}` : '')
}

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const tagText = (xml: string, tag: string): string | null =>
  new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)</${tag}>`).exec(xml)?.[1] ?? null

/** The resources of one `<note>`, each with the MD5 that its `<en-media>` names it by. */
export function enexResources(note: string): EnexResource[] {
  return [...note.matchAll(/<resource>([\s\S]*?)<\/resource>/g)].map(([, inner]) => {
    const data = Buffer.from((tagText(inner, 'data') ?? '').replace(/\s+/g, ''), 'base64')
    const written = tagText(inner, 'file-name')
    // The name alone: one with folders in it could have put the file outside the attachments folder.
    const fileName = written === null ? null : decodeEntities(written.trim()).split(/[\\/]/).pop()!
    const hash = crypto.createHash('md5').update(data).digest('hex')
    return { hash, mime: (tagText(inner, 'mime') ?? '').trim(), fileName, data }
  })
}

/** The name for a resource's file: the export's, or "Attachment" with an extension for its type. */
export function resourceFileName(resource: EnexResource): { base: string; extension: string } {
  const name = resource.fileName?.startsWith('.') ? '' : (resource.fileName ?? '')
  const dot = name.lastIndexOf('.')
  if (dot > 0) return { base: name.slice(0, dot), extension: name.slice(dot) }
  return { base: name || 'Attachment', extension: extensionOf(resource.mime) }
}

/** The note's `<en-media>`, each a picture or a link to the file the import wrote; one whose file did not come goes. */
export function withMedia(content: string, placed: ReadonlyMap<string, PlacedMedia>): string {
  return content.replace(/<en-media\b([^>]*?)\/?>(?:<\/en-media>)?/gi, (_m, attributes: string) => {
    const hash = /\bhash="([0-9a-f]+)"/i.exec(attributes)?.[1].toLowerCase()
    const put = hash === undefined ? undefined : placed.get(hash)
    if (!put) return ''
    const address = escapeHtml(markdownPath(put.relPath))
    if (put.mime.startsWith('image/')) return `<img src="${address}" alt="">`
    return `<a href="${address}">${escapeHtml(put.name)}</a>`
  })
}
