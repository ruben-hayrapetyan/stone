import { BrowserWindow, dialog } from 'electron'
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { ensureDir, sanitizeFilename, uniquePath } from './vault/fs'
import { htmlToMarkdown as convertHtml } from './html-markdown'
import { relinkAssets, relinkEmbeds } from './import-assets'
import { evernoteNoteLinks, notePlacesByTitle } from './enex-links'
import {
  NOTE_FILE_RE,
  importedFolders,
  isImportedFile,
  notionLinks,
  relinkNotePaths,
  stripNotionHash
} from './import-paths'
import { notionProperty } from './notion-properties'
import { notionCallouts } from './notion-blocks'
import { enexResources, resourceFileName, withMedia, type EnexResource, type PlacedMedia } from './enex-media'
import { enexTasks, withTasks, type EnexTask } from './enex-tasks'
import { flowList } from '@shared/frontmatter'
import { nameKey } from '@shared/link-index'

/**
 * Importers.
 *
 * Adoption depends on these more than on any feature — a vault you have to
 * retype is a vault nobody moves to. Each importer's job is the same: get the
 * content in as markdown Stone already understands, and convert the source's
 * idea of metadata into frontmatter and Stone's task tokens.
 *
 * Nothing here writes outside the chosen destination folder, and every file is
 * read defensively: a single malformed export must not abort the run.
 */

export type ImportKind = 'notion' | 'evernote' | 'appleNotes' | 'markdown'

export interface ImportResult {
  imported: number
  skipped: number
  folder: string
  warnings: string[]
}


async function walk(dir: string, match: (name: string) => boolean): Promise<string[]> {
  const out: string[] = []
  async function visit(current: string): Promise<void> {
    let entries: fsSync.Dirent[]
    try {
      entries = await fs.readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      // A hidden folder is the old app's own, `.obsidian` or `.trash`, whose deleted notes came back (decision 342).
      if (entry.name.startsWith('.')) continue
      const abs = path.join(current, entry.name)
      if (entry.isDirectory()) await visit(abs)
      else if (entry.isFile() && match(entry.name)) out.push(abs)
    }
  }
  await visit(dir)
  return out
}

/**
 * Notion's markdown export is already markdown, but its conventions differ:
 * a leading `# Title` duplicating the filename, a `Property: value` block under
 * it instead of frontmatter, and hashed filenames that break every link.
 */
function convertNotionNote(raw: string, title: string, noteDir: string, notesAt: ReadonlyMap<string, string>): string {
  const lines = raw.split(/\r?\n/)
  let cursor = 0

  // Drop the H1 that repeats the filename.
  while (cursor < lines.length && !lines[cursor].trim()) cursor++
  if (cursor < lines.length && lines[cursor].startsWith('# ')) {
    const heading = lines[cursor].slice(2).trim()
    if (heading.toLowerCase() === title.toLowerCase()) cursor++
  }

  // Notion writes properties as `Key: value` lines directly beneath the title.
  const props: string[] = []
  let scan = cursor
  while (scan < lines.length && !lines[scan].trim()) scan++
  while (scan < lines.length) {
    const line = lines[scan]
    if (!line.trim()) break
    const prop = /^([A-Za-z][A-Za-z0-9 _-]{0,40}):\s*(.*)$/.exec(line)
    if (!prop) break
    const written = notionProperty(prop[1], prop[2])
    if (written) props.push(written)
    scan++
  }
  if (props.length > 0) cursor = scan

  let body = lines.slice(cursor).join('\n').trimStart()

  // A path that does not decode names no exported page; decoding it threw and stopped the import (decision 265).
  body = notionCallouts(notionLinks(body, noteDir, notesAt))

  // Notion's todo blocks are already `- [ ]`, but its checked form uses `[x]`
  // with a leading bullet character on some exports.
  body = body.replace(/^\s*[•‣]\s*\[( |x)\]/gim, (m) => m.replace(/[•‣]\s*/, '- '))

  const frontmatter = props.length > 0 ? `---\n${props.join('\n')}\n---\n\n` : ''
  return `${frontmatter}${body}\n`
}

/** Strip HTML to text, preserving paragraph and list structure. */
function htmlToMarkdown(html: string): string {
  return convertHtml(html, { evernoteTodos: true })
}

/** Evernote `.enex` is XML holding one `<note>` per exported note. */
interface EnexNote {
  title: string
  /** The note's ENML, its HTML, converted once its resources are in the vault. */
  content: string
  resources: EnexResource[]
  created: string | null
  tags: string[]
  /** Evernote 10's tasks, kept beside the content (decision 363). */
  tasks: EnexTask[]
}

function parseEnex(xml: string): EnexNote[] {
  const notes: EnexNote[] = []
  const noteRe = /<note>([\s\S]*?)<\/note>/g
  let m: RegExpExecArray | null

  while ((m = noteRe.exec(xml)) !== null) {
    const block = m[1]
    const content = /<content>([\s\S]*?)<\/content>/.exec(block)?.[1] ?? ''
    // The note's own fields, read past its content and its tasks: a note with no date took its first task's.
    const own = block.replace(/<content>[\s\S]*?<\/content>/, '').replace(/<task>[\s\S]*?<\/task>/g, '')
    const title = /<title>([\s\S]*?)<\/title>/.exec(own)?.[1]?.trim() ?? 'Untitled'
    const created = /<created>(\d{8})T/.exec(own)?.[1] ?? null
    const tags = [...own.matchAll(/<tag>([\s\S]*?)<\/tag>/g)].map((t) => t[1].trim())

    const inner = content.replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '')
    notes.push({
      title: decodeEntities(title),
      content: inner,
      resources: enexResources(block),
      tasks: enexTasks(block),
      created: created ? `${created.slice(0, 4)}-${created.slice(4, 6)}-${created.slice(6, 8)}` : null,
      tags: tags.map((t) => decodeEntities(t).replace(/\s+/g, '-'))
    })
  }
  return notes
}

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
}

async function chooseSource(kind: ImportKind): Promise<string | null> {
  const win = BrowserWindow.getFocusedWindow()
  const wantsFile = kind === 'evernote'
  const options: Electron.OpenDialogOptions = wantsFile
    ? {
        title: 'Choose an Evernote export',
        properties: ['openFile'],
        filters: [{ name: 'Evernote export', extensions: ['enex'] }]
      }
    : {
        title:
          kind === 'notion'
            ? 'Choose the unzipped Notion export folder'
            : kind === 'appleNotes'
              ? 'Choose the exported Apple Notes folder'
              : 'Choose a folder of markdown files',
        properties: ['openDirectory'],
        buttonLabel: 'Import from here'
      }

  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  return result.canceled || result.filePaths.length === 0 ? null : result.filePaths[0]
}

/**
 * Run an import into `<vault>/<destination>`. Attachments referenced by the
 * source are copied alongside so images survive the move.
 */
export async function runImport(
  kind: ImportKind,
  vaultPath: string,
  destination: string,
  attachmentsFolder: string
): Promise<ImportResult | null> {
  const source = await chooseSource(kind)
  if (!source) return null

  const targetDir = path.join(vaultPath, ...destination.split('/').filter(Boolean))
  await ensureDir(targetDir)

  const warnings: string[] = []
  let imported = 0
  let skipped = 0

  const write = async (title: string, body: string, folders: string[] = []): Promise<void> => {
    const dir = path.join(targetDir, ...folders)
    await ensureDir(dir)
    const absPath = await uniquePath(dir, sanitizeFilename(title))
    await fs.writeFile(absPath, body, 'utf8')
    imported++
  }

  if (kind === 'evernote') {
    let xml: string
    try {
      xml = await fs.readFile(source, 'utf8')
    } catch {
      return { imported: 0, skipped: 0, folder: destination, warnings: ['That export could not be read.'] }
    }
    const notes = parseEnex(xml)
    const notesAt = notePlacesByTitle(notes.map((note) => note.title), destination)
    for (const note of notes) {
      const placed = await placeMedia(note.resources, vaultPath, attachmentsFolder, warnings)
      const content = withTasks(withMedia(note.content, placed), note.tasks)
      const markdown = evernoteNoteLinks(htmlToMarkdown(content), notesAt)
      if (/<en-crypt\b/i.test(note.content)) {
        warnings.push(`"${note.title}" holds encrypted text, which came in still encrypted.`)
      }
      const front: string[] = []
      if (note.created) front.push(`date: ${note.created}`)
      if (note.tags.length > 0) front.push(`tags: ${flowList(note.tags)}`)
      const body = front.length > 0 ? `---\n${front.join('\n')}\n---\n\n${markdown}\n` : `${markdown}\n`
      await write(note.title, body)
    }
    return { imported, skipped, folder: destination, warnings }
  }

  const files = await walk(source, (name) => NOTE_FILE_RE.test(name))
  if (files.length === 0) {
    return {
      imported: 0,
      skipped: 0,
      folder: destination,
      warnings: ['No importable files were found in that folder.']
    }
  }

  // The files that came with the notes are placed first, so that each note's links to them can follow.
  const placed = await placeAssets(source, vaultPath, attachmentsFolder, warnings)
  const notesAt = notePlaces(source, destination, files)

  for (const file of files) {
    const ext = path.extname(file).toLowerCase()
    let raw: string
    try {
      raw = await fs.readFile(file, 'utf8')
    } catch {
      skipped++
      warnings.push(`Could not read ${path.basename(file)}.`)
      continue
    }

    const title = noteTitle(file)
    const exportDir = toPosix(path.relative(source, path.dirname(file)))
    let body: string
    if (ext === '.html' || ext === '.htm') body = `${htmlToMarkdown(raw)}\n`
    else if (kind === 'notion') body = convertNotionNote(raw, title, exportDir, notesAt)
    else body = raw.endsWith('\n') ? raw : `${raw}\n`

    const withFiles = relinkEmbeds(relinkAssets(body, exportDir, placed), exportDir, placed, attachmentsFolder)
    await write(title, relinkNotePaths(withFiles, notesAt), importedFolders(exportDir))
  }

  return { imported, skipped, folder: destination, warnings }
}

const toPosix = (relPath: string): string => relPath.split(path.sep).join('/')

const noteTitle = (file: string): string =>
  stripNotionHash(path.basename(file, path.extname(file))).trim() || 'Untitled'

/**
 * Where each note of a folder import goes in the vault, by its path in the export as the link index keys a name, so
 * a link by path can follow it there (decision 346).
 */
function notePlaces(source: string, destination: string, files: string[]): Map<string, string> {
  const places = new Map<string, string>()
  for (const file of files) {
    const exportDir = toPosix(path.relative(source, path.dirname(file)))
    const exportPath = toPosix(path.relative(source, file)).replace(/\.[^./]+$/, '')
    const folders = [...destination.split('/').filter(Boolean), ...importedFolders(exportDir)]
    places.set(nameKey(exportPath), [...folders, sanitizeFilename(noteTitle(file))].join('/'))
  }
  return places
}

/**
 * Writes an Evernote note's resources into the attachments folder, each under a name no file there has yet, and
 * gives where each went by the hash its `<en-media>` names it by (decision 341).
 */
async function placeMedia(
  resources: EnexResource[],
  vaultPath: string,
  attachmentsFolder: string,
  warnings: string[]
): Promise<Map<string, PlacedMedia>> {
  const placed = new Map<string, PlacedMedia>()
  if (resources.length === 0) return placed
  const assetDir = path.join(vaultPath, ...attachmentsFolder.split('/').filter(Boolean))
  await ensureDir(assetDir)
  for (const resource of resources) {
    // A picture shown twice is one resource written twice in the export.
    if (placed.has(resource.hash)) continue
    const { base, extension } = resourceFileName(resource)
    try {
      const target = await uniquePath(assetDir, sanitizeFilename(base), undefined, extension)
      await fs.writeFile(target, resource.data, { flag: 'wx' })
      const relPath = toPosix(path.relative(vaultPath, target))
      placed.set(resource.hash, { relPath, mime: resource.mime, name: `${base}${extension}` })
    } catch {
      warnings.push(`Could not write ${base}${extension}.`)
    }
  }
  return placed
}

/**
 * Copies the export's pictures and files into the attachments folder, each under a name no file there has yet, and
 * gives where each went by its path within the export. Copied under their bare names, a Notion export's
 * `Untitled.png`s went each over the last and over the vault's own (decision 340).
 */
async function placeAssets(
  source: string,
  vaultPath: string,
  attachmentsFolder: string,
  warnings: string[]
): Promise<Map<string, string>> {
  const placed = new Map<string, string>()
  const assets = await walk(source, isImportedFile)
  if (assets.length === 0) return placed
  const assetDir = path.join(vaultPath, ...attachmentsFolder.split('/').filter(Boolean))
  await ensureDir(assetDir)
  for (const asset of assets) {
    const extension = path.extname(asset)
    try {
      const target = await uniquePath(assetDir, stripNotionHash(path.basename(asset, extension)), undefined, extension)
      await fs.copyFile(asset, target, fsSync.constants.COPYFILE_EXCL)
      placed.set(toPosix(path.relative(source, asset)), toPosix(path.relative(vaultPath, target)))
    } catch {
      warnings.push(`Could not copy ${path.basename(asset)}.`)
    }
  }
  return placed
}
