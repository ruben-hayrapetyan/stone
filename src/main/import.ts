import { BrowserWindow, dialog } from 'electron'
import fs from 'node:fs/promises'
import fsSync from 'node:fs'
import path from 'node:path'
import { ensureDir, insideFolder, sanitizeFilename, saveAttachment, uniquePath } from './vault/fs'
import { importedText } from './vault/legacy-text'
import { htmlToMarkdown as convertHtml } from './html-markdown'
import { relinkAssets, relinkEmbeds } from './import-assets'
import { evernoteNoteLinks, notePlacesByTitle } from './enex-links'
import {
  NOTE_FILE_RE,
  freeNames,
  importedFolders,
  isImportedFile,
  isPassedOver,
  notionLinks,
  notionPageLink,
  pageFolders,
  pipesEscapedInTables,
  relinkMarkdownNotes,
  relinkNotePaths,
  stripNotionHash
} from './import-paths'
import { notionProperty, notionPropertyLine } from './notion-properties'
import { notionCallouts } from './notion-blocks'
import { notionFrontmatter, notionHtmlProperties, readsProperties } from './notion-page'
import { resourceFileName, withMedia, type EnexResource, type PlacedMedia } from './enex-media'
import { withTasks } from './enex-tasks'
import { enexFrontmatter, enexNote, enexNoteBlocks, enexTitle } from './enex-notes'
import { picturesAsFiles } from '@shared/data-pictures'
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
      if (isPassedOver(entry.name)) continue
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
function convertNotionNote(
  raw: string,
  title: string,
  noteDir: string,
  notesAt: ReadonlyMap<string, string>,
  withProperties: boolean
): string {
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
  while (withProperties && scan < lines.length) {
    const line = lines[scan]
    if (!line.trim()) break
    const prop = notionPropertyLine(line)
    if (!prop) break
    const written = notionProperty(prop.name, prop.value)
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

  return `${notionFrontmatter(props)}${body}\n`
}

/** Strip HTML to text, preserving paragraph and list structure. */
function htmlToMarkdown(html: string): string {
  return convertHtml(html, { evernoteTodos: true })
}

/** Evernote `.enex` is XML holding one `<note>` per exported note. */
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

  const targetDir = insideFolder(vaultPath, destination)
  await ensureDir(targetDir)

  const warnings: string[] = []
  let imported = 0
  let skipped = 0

  // `name` is the one `writtenNames` gave the note, which its links were planned to.
  // A picture a page held in its address is written as a file, as a pasted one is (decision 499).
  const savePicture = (base64: string, name: string): Promise<string> =>
    saveAttachment(vaultPath, attachmentsFolder, Buffer.from(base64, 'base64'), name)
  const write = async (name: string, body: string, folders: string[] = []): Promise<void> => {
    const dir = path.join(targetDir, ...folders)
    await ensureDir(dir)
    const absPath = await uniquePath(dir, name)
    await fs.writeFile(absPath, await picturesAsFiles(pipesEscapedInTables(body), savePicture), 'utf8')
    imported++
  }

  if (kind === 'evernote') {
    // Read twice, a note at a time: no string could hold an export with its attachments (decision 408), and every
    // note's title is wanted before the first is written, for the links between them.
    const blocks = (): AsyncGenerator<string> =>
      enexNoteBlocks(fsSync.createReadStream(source, { highWaterMark: 1024 * 1024 }))
    const titles: string[] = []
    try {
      for await (const block of blocks()) titles.push(enexTitle(block))
    } catch {
      return { imported: 0, skipped: 0, folder: destination, warnings: ['That export could not be read.'] }
    }
    const names = await writtenNames(targetDir, titles.map((title) => ({ folders: [], base: sanitizeFilename(title) })))
    const notesAt = notePlacesByTitle(titles, names, destination)
    let written = 0
    for await (const block of blocks()) {
      const note = enexNote(block)
      const placed = await placeMedia(note.resources, vaultPath, attachmentsFolder, warnings)
      const content = withTasks(withMedia(note.content, placed), note.tasks)
      const markdown = evernoteNoteLinks(htmlToMarkdown(content), notesAt)
      if (/<en-crypt\b/i.test(note.content)) {
        warnings.push(`"${note.title}" holds encrypted text, which came in still encrypted.`)
      }
      await write(names[written++], `${enexFrontmatter(note)}${markdown}\n`)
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
  const { folders, names } = await plannedPlaces(targetDir, source, files, kind)
  const notesAt = notePlaces(source, destination, files, folders, names)
  // Which pages have properties: those in a database's folder, named by its table (decision 501).
  const pathOf = (file: string): string => toPosix(path.relative(source, file))
  const pagePaths = files.map(pathOf)
  const tables = kind === 'notion' ? (await walk(source, (name) => /\.csv$/i.test(name))).map(pathOf) : []

  for (const [index, file] of files.entries()) {
    const ext = path.extname(file).toLowerCase()
    let raw: string
    try {
      raw = importedText(await fs.readFile(file), ext === '.html' || ext === '.htm')
    } catch {
      skipped++
      warnings.push(`Could not read ${path.basename(file)}.`)
      continue
    }

    const title = noteTitle(file)
    const exportDir = exportDirOf(source, file)
    let body: string
    if (ext === '.html' || ext === '.htm') {
      // A Notion page's properties table is its frontmatter, as from the markdown export (decision 500).
      const pageLink = (href: string, label: string): string | null => notionPageLink(href, label, exportDir, notesAt)
      const page = kind === 'notion' ? notionHtmlProperties(raw, pageLink) : { properties: [], html: raw }
      const markdown = htmlToMarkdown(page.html)
      const linked = kind === 'notion' ? notionLinks(markdown, exportDir, notesAt) : markdown
      body = `${notionFrontmatter(page.properties)}${linked}\n`
    }
    else if (kind === 'notion') {
      body = convertNotionNote(raw, title, exportDir, notesAt, readsProperties(pathOf(file), pagePaths, tables))
    }
    else body = raw.endsWith('\n') ? raw : `${raw}\n`

    const withFiles = relinkEmbeds(relinkAssets(body, exportDir, placed), exportDir, placed, attachmentsFolder)
    const linked = relinkNotePaths(relinkMarkdownNotes(withFiles, exportDir, notesAt), notesAt)
    await write(names[index], linked, folders[index])
  }

  return { imported, skipped, folder: destination, warnings }
}

const toPosix = (relPath: string): string => relPath.split(path.sep).join('/')

const noteTitle = (file: string): string =>
  stripNotionHash(path.basename(file, path.extname(file))).trim() || 'Untitled'

/** The folder a file of the export is in, from the export's top, as a link in the export names it. */
const exportDirOf = (source: string, file: string): string => toPosix(path.relative(source, path.dirname(file)))

/** The names of the notes a folder holds, none where there is no such folder yet. */
async function noteNamesIn(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir).catch(() => [] as string[])
  return entries.filter((name) => /\.md$/i.test(name)).map((name) => name.replace(/\.md$/i, ''))
}

/**
 * The name each note is written under, in the folder it goes to: its own, or with ` 2`, ` 3` and on where the
 * folder or a note before it has it. Worked out before any is written, so the links between them can be planned to
 * where they go (decision 417).
 */
async function writtenNames(targetDir: string, notes: { folders: string[]; base: string }[]): Promise<string[]> {
  const byFolder = new Map<string, number[]>()
  notes.forEach((note, index) => {
    const key = note.folders.join('/').toLowerCase()
    byFolder.set(key, [...(byFolder.get(key) ?? []), index])
  })
  const names: string[] = []
  for (const indexes of byFolder.values()) {
    const taken = await noteNamesIn(path.join(targetDir, ...notes[indexes[0]].folders))
    const free = freeNames(indexes.map((index) => notes[index].base), taken)
    indexes.forEach((index, at) => (names[index] = free[at]))
  }
  return names
}

/**
 * Where each note of a folder import goes in the vault, by its path in the export as the link index keys a name, so
 * a link by path can follow it there (decision 346).
 */
function notePlaces(
  source: string,
  destination: string,
  files: string[],
  folders: string[][],
  names: string[]
): Map<string, string> {
  const places = new Map<string, string>()
  files.forEach((file, index) => {
    const placed = [...destination.split('/').filter(Boolean), ...folders[index], names[index]]
    places.set(nameKey(exportPathOf(source, file)), placed.join('/'))
  })
  return places
}

/** A file's path in the export, without its extension. */
const exportPathOf = (source: string, file: string): string =>
  toPosix(path.relative(source, file)).replace(/\.[^./]+$/, '')

/**
 * Where each note of a folder import is written, its folders within the destination and its name, a level of the
 * export at a time, parents first, so a Notion page's folder of subpages takes the name its page was written under
 * (third audit, import 12).
 */
async function plannedPlaces(
  targetDir: string,
  source: string,
  files: string[],
  kind: ImportKind
): Promise<{ folders: string[][]; names: string[] }> {
  const depthOf = (file: string): number => exportPathOf(source, file).split('/').length
  const written = new Map<string, string[]>()
  const folders: string[][] = []
  const names: string[] = []
  for (const depth of [...new Set(files.map(depthOf))].sort((a, b) => a - b)) {
    const level = files.flatMap((file, index) => (depthOf(file) === depth ? [index] : []))
    for (const index of level) {
      const exportDir = exportDirOf(source, files[index])
      folders[index] = kind === 'notion' ? pageFolders(exportDir, written) : importedFolders(exportDir)
    }
    const planned = level.map((index) => ({ folders: folders[index], base: sanitizeFilename(noteTitle(files[index])) }))
    const levelNames = await writtenNames(targetDir, planned)
    level.forEach((index, at) => {
      names[index] = levelNames[at]
      written.set(exportPathOf(source, files[index]), [...folders[index], names[index]])
    })
  }
  return { folders, names }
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
  const assetDir = insideFolder(vaultPath, attachmentsFolder)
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
  const assetDir = insideFolder(vaultPath, attachmentsFolder)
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
