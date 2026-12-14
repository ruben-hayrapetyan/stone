/**
 * An Evernote note's pictures and files come in with it (PROGRESS.md decision 341). An export holds each as a
 * `<resource>`, its bytes in base64, and the note shows it with an `<en-media>` that names it by the MD5 of those
 * bytes. The import read neither, so every picture and attachment was left behind without a word.
 */
import crypto from 'node:crypto'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { enexResources, resourceFileName, withMedia, type EnexResource } from '../../src/main/enex-media'

const md5 = (data: Buffer): string => crypto.createHash('md5').update(data).digest('hex')
const resource = (data: string, mime: string, attributes = ''): string =>
  `<resource><data encoding="base64">${Buffer.from(data).toString('base64')}</data><mime>${mime}</mime>` +
  `<resource-attributes>${attributes}</resource-attributes></resource>`

describe('an Evernote note’s resources (decision 341)', () => {
  it('are read with their bytes, type, file name and the hash the note names them by', () => {
    const named = resource('hello', 'image/png', '<file-name>pic.png</file-name>')
    const note = `<title>T</title><content></content>${named}`
    const [found] = enexResources(note)
    expect(found.data.toString()).toBe('hello')
    expect(found).toMatchObject({ hash: '5d41402abc4b2a76b9719d911017c592', mime: 'image/png', fileName: 'pic.png' })
  })

  it('read base64 broken over lines, and a file name’s entities, without its folders', () => {
    const lines = Buffer.from('a longer body').toString('base64').replace(/(.{4})/g, '$1\n')
    const data = `<data encoding="base64">\n${lines}</data>`
    const note = `<resource>${data}<mime>application/pdf</mime><resource-attributes>` +
      '<file-name>../../Tom &amp; Jerry.pdf</file-name></resource-attributes></resource>'
    const [found] = enexResources(note)
    expect(found.data.toString()).toBe('a longer body')
    expect(found.fileName).toBe('Tom & Jerry.pdf')
  })

  it('have no file name when the export gives none', () => {
    expect(enexResources(resource('x', 'image/jpeg'))[0].fileName).toBeNull()
  })

  it('are empty, of no type, when the export gives no bytes and no type', () => {
    const [found] = enexResources('<resource></resource>')
    expect(found).toMatchObject({ hash: 'd41d8cd98f00b204e9800998ecf8427e', mime: '', fileName: null })
    expect(found.data.length).toBe(0)
  })
})

describe('a resource’s file name (decision 341)', () => {
  const of = (fileName: string | null, mime: string): EnexResource =>
    ({ hash: '', mime, fileName, data: Buffer.from('') })

  it('is the export’s, split from its extension', () => {
    expect(resourceFileName(of('Photo 1.png', 'image/png'))).toEqual({ base: 'Photo 1', extension: '.png' })
  })

  it('is “Attachment” without one, its extension from its type', () => {
    expect(resourceFileName(of(null, 'image/jpeg'))).toEqual({ base: 'Attachment', extension: '.jpg' })
    expect(resourceFileName(of(null, 'application/pdf'))).toEqual({ base: 'Attachment', extension: '.pdf' })
    expect(resourceFileName(of('', 'application/x-unknown'))).toEqual({ base: 'Attachment', extension: '' })
    expect(resourceFileName(of('.hidden', 'image/png'))).toEqual({ base: 'Attachment', extension: '.png' })
  })

  it('takes the extension of a sound, a film or a document from its type, so its link plays or opens it', () => {
    // Evernote keeps a voice memo or a Word document without a name; they came in as "Attachment" alone, and a link
    // to a file without an extension did nothing (third audit, import 17).
    const extension = (mime: string): string => resourceFileName(of(null, mime)).extension
    expect(extension('audio/x-m4a')).toBe('.m4a')
    expect(extension('audio/mp4')).toBe('.m4a')
    expect(extension('audio/mpeg')).toBe('.mp3')
    expect(extension('video/quicktime')).toBe('.mov')
    expect(extension('application/vnd.openxmlformats-officedocument.wordprocessingml.document')).toBe('.docx')
    expect(extension('application/msword')).toBe('.doc')
    expect(extension('text/plain')).toBe('.txt')
  })

  it('takes a plain kind’s name as its extension, and none from a kind named otherwise', () => {
    const extension = (mime: string): string => resourceFileName(of(null, mime)).extension
    expect(extension('audio/amr')).toBe('.amr')
    expect(extension('VIDEO/MP4')).toBe('.mp4')
    expect(extension('application/octet-stream')).toBe('')
    expect(extension('')).toBe('')
  })
})

describe('a note’s media (decision 341)', () => {
  const placed = new Map([
    ['aaaa', { relPath: 'Attachments/Photo 1.png', mime: 'image/png', name: 'Photo 1.png' }],
    ['bbbb', { relPath: 'Attachments/Report.pdf', mime: 'application/pdf', name: 'Report <final>.pdf' }]
  ])

  it('shows a picture, and links any other file by its name', () => {
    const picture = '<div><en-media hash="AAAA" type="image/png"/></div>'
    const content = `${picture}<div><en-media type="application/pdf" hash="bbbb"></en-media></div>`
    expect(withMedia(content, placed)).toBe(
      '<div><img src="/Attachments/Photo%201.png" alt=""></div>' +
        '<div><a href="/Attachments/Report.pdf">Report &lt;final&gt;.pdf</a></div>'
    )
  })

  it('leaves out one whose file did not come', () => {
    expect(withMedia('a<en-media hash="cccc" type="image/png"/>b<en-media type="image/png"/>c', placed)).toBe('abc')
  })
})

describe('a note’s media, for any bytes (decision 341)', () => {
  it('is found by the hash of its bytes', () => {
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 0, maxLength: 64 }), (bytes) => {
        const data = Buffer.from(bytes)
        const base64 = `<data encoding="base64">${data.toString('base64')}</data>`
        const note = `<resource>${base64}<mime>image/gif</mime></resource>`
        const [found] = enexResources(note)
        expect(found.hash).toBe(md5(data))
        const put = new Map([[found.hash, { relPath: 'A/b.gif', mime: found.mime, name: 'b.gif' }]])
        expect(withMedia(`<en-media hash="${md5(data)}"/>`, put)).toBe('<img src="/A/b.gif" alt="">')
      })
    )
  })
})
