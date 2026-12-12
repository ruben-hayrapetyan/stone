import crypto from 'node:crypto'
import { markdownPath } from '@shared/markdown-link'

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

const EXTENSIONS: Record<string, string> = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'application/pdf': '.pdf'
}

const decodeXml = (text: string): string =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')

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
    const fileName = written === null ? null : decodeXml(written.trim()).split(/[\\/]/).pop()!
    const hash = crypto.createHash('md5').update(data).digest('hex')
    return { hash, mime: (tagText(inner, 'mime') ?? '').trim(), fileName, data }
  })
}

/** The name for a resource's file: the export's, or "Attachment" with an extension for its type. */
export function resourceFileName(resource: EnexResource): { base: string; extension: string } {
  const name = resource.fileName?.startsWith('.') ? '' : (resource.fileName ?? '')
  const dot = name.lastIndexOf('.')
  if (dot > 0) return { base: name.slice(0, dot), extension: name.slice(dot) }
  return { base: name || 'Attachment', extension: EXTENSIONS[resource.mime] ?? '' }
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
