import { BrowserWindow, app, dialog, shell } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { markdownToHtml, escapeHtml, stripFrontmatter } from '@shared/markdown-html'
import { MARKER_RE } from '@shared/print-markers'
import { withoutTitleHeading } from '@shared/note-excerpt'
import { mathAsMathml } from '@shared/math-mathml'
import type { DrawnPage, Note, PdfExportOptions, PrintPayload } from '@shared/types'
import type { BlockOutput } from '@shared/output-html'
import type { AssetPlace } from '@shared/attachments'
import { toISODate } from '@shared/nl-date'
import { pageTexts } from './lib/pdf-pages'
import { filesFolderOf, hrefBeside, namesBeside } from './page-files'
import { drawFigures, renderToPdf } from './print'
import { loadSettings } from './settings'
import { copyVault } from './vault/copy'
import { isInsideVault } from './vault/fs'

/**
 * Export.
 *
 * Markdown is already the storage format, so exporting it is a copy. HTML and
 * PDF need the note rendered, and the rendering itself lives in two other
 * places: `@shared/markdown-html` turns markdown into HTML, and the print
 * window turns that HTML into pages. What is left here is the part that is
 * genuinely about exporting — where the file goes, what paper it is for, and
 * how the contents page learns its page numbers.
 *
 * Rendering deliberately does not depend on which note is open, or on the
 * editor's live-preview decorations. An export reads the vault.
 */

/** A small sheet for the standalone HTML export, which has no app around it. */
const HTML_CSS = `
  :root { color-scheme: light; }
  * { box-sizing: border-box; }
  body {
    margin: 0 auto; padding: 48px 32px; max-width: 46rem;
    font: 16px/1.6 'Inter', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;
    color: #37352f; background: #fff;
  }
  h1 { font-size: 2.2rem; letter-spacing: -0.02em; margin: 0 0 .3em; }
  h2 { font-size: 1.45rem; letter-spacing: -0.015em; margin: 1.6em 0 .35em; }
  h3 { font-size: 1.15rem; margin: 1.4em 0 .3em; }
  h4, h5, h6 { font-size: 1rem; margin: 1.2em 0 .3em; }
  p, li { margin: 0 0 .55em; }
  ul, ol { padding-left: 1.4em; margin: 0 0 .8em; }
  li.task { list-style: none; }
  li.task--done { color: rgb(55 53 47 / 45%); text-decoration: line-through; }
  .task__box { display: inline-block; width: .8em; height: .8em; margin-right: .4em;
               border: 1px solid rgb(55 53 47 / 36%); border-radius: 2px; }
  .task__box--done { background: rgb(55 53 47 / 65%); }
  li.task--cancelled { color: rgb(55 53 47 / 38%); text-decoration: line-through; }
  .task__box { position: relative; }
  .task__box--doing::after, .task__box--cancelled::after { content: ''; position: absolute; left: 50%; top: 50%;
               transform: translate(-50%, -50%); background: rgb(55 53 47 / 65%); }
  .task__box--doing::after { width: .4em; height: .4em; border-radius: 1px; }
  .task__box--cancelled::after { width: .5em; height: 1.4px; }
  code { background: #f4f4f2; border-radius: 3px; padding: .12em .3em; font-size: .88em;
         font-family: ui-monospace, 'SF Mono', Menlo, Consolas, monospace; }
  pre { background: #f7f7f5; border: 1px solid rgb(55 53 47 / 9%); border-radius: 6px;
        padding: 14px 16px; overflow-x: auto; }
  pre code { background: none; padding: 0; }
  .md-output { margin: -.4em 0 1em; padding: 2px 0 2px 14px; border-left: 2px solid rgb(55 53 47 / 12%); }
  .md-output__text { background: none; border: 0; padding: 4px 0; margin: 0; white-space: pre-wrap;
                     font: .85em/1.5 ui-monospace, 'SF Mono', Menlo, Consolas, monospace; }
  .md-output__err { color: #b3261e; }
  .md-output__picture { display: block; max-width: 100%; margin: 6px 0; }
  .md-output__html { display: block; width: 100%; border: 0; margin: 6px 0; }
  blockquote { margin: 0 0 .8em; padding-left: 14px; border-left: 3px solid rgb(55 53 47 / 16%);
               color: rgb(55 53 47 / 72%); }
  .callout { background: #f7f7f5; border-left: 3px solid rgb(55 53 47 / 24%);
             border-radius: 0 4px 4px 0; padding: 8px 12px; margin: 0 0 .9em; }
  .callout p:last-child { margin-bottom: 0; }
  table { border-collapse: collapse; width: 100%; margin: 0 0 1em; font-size: .94em; }
  th, td { border: 1px solid rgb(55 53 47 / 14%); padding: 6px 10px; text-align: left; }
  th { background: #f7f7f5; font-weight: 600; }
  hr { border: 0; border-top: 1px solid rgb(55 53 47 / 14%); margin: 1.6em 0; }
  img { max-width: 100%; }
  a { color: #337ea9; }
  figure { margin: 1.2em 0; text-align: center; }
  figure figcaption { font-size: .78rem; color: rgb(55 53 47 / 55%); margin-top: .4em; }
  .md-mermaid svg, .md-svg svg { max-width: 100%; height: auto; }
  .md-pdf img { border: 1px solid rgb(55 53 47 / 14%); }
  .md-media { max-width: 100%; }
  .wikilink { color: #337ea9; border-bottom: 1px solid rgb(51 126 169 / 30%); }
  .md-embed { border-left: 2px solid rgb(55 53 47 / 14%); padding-left: 14px; }
  .md-embed__from { font-size: .74rem; text-transform: uppercase; letter-spacing: .06em;
                    color: rgb(55 53 47 / 50%); margin: 0 0 .4em; }
  .md-math--block { text-align: center; margin: 1em 0; }
  .meta { color: rgb(55 53 47 / 50%); font-size: .82rem; margin: 0 0 2em; }
  @page { margin: 18mm; }
`

/**
 * An exported HTML page has to carry its pictures, since a `src` pointing at the vault works on this machine until
 * the note is moved or sent to anyone, which is the only reason to export HTML in the first place. Images are taken
 * in as data URIs; anything larger than the cap, and anything that is not an image, is copied into a folder beside
 * the page rather than bloating it (decision 479), where it was a `file://` address that named this computer's
 * folders to anyone the page was sent to.
 */
const MAX_INLINE_BYTES = 8 * 1024 * 1024

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp'
}

/** A file taken into the page at an address, or one to copy beside it. */
type Asset = { url: string } | { beside: string }

async function inlineAsset(vaultPath: string, relPath: string): Promise<Asset> {
  const absolute = path.resolve(vaultPath, ...relPath.split('/'))
  // Nothing from outside the vault is read into a page meant to be shared, as the app shows nothing from there
  // either: `../../Private/scan.png` in someone else's note was (decision 439).
  if (!isInsideVault(vaultPath, absolute)) return { url: relPath }
  try {
    const stat = await fs.stat(absolute)
    const mime = MIME[path.extname(absolute).toLowerCase()]
    if (!mime || stat.size > MAX_INLINE_BYTES) return { beside: absolute }
    const data = await fs.readFile(absolute)
    return { url: `data:${mime};base64,${data.toString('base64')}` }
  } catch {
    // A file that is not there is left as the note wrote it, as no address on this computer would reach it.
    return { url: relPath }
  }
}

/** The page, and the files to copy into `filesFolder` beside it, each by the name the page links it by. */
export async function noteToHtmlDocument(
  note: Note,
  vaultPath: string | null,
  filesFolder: string,
  outputs: BlockOutput[] = []
): Promise<{ html: string; files: Map<string, string> }> {
  const edited = new Date(note.mtime).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })

  const settings = await loadSettings()
  const attachmentsFolder = settings.attachmentsFolder
  // Embedded notes are read in as the PDF export reads them; without them an embed printed as a bare link
  // with its `!` left in front (decision 207).
  const embeds = await resolveEmbeds(note)
  const markdown = withoutTitleHeading(note.content, note.title)

  // Two passes, because reading a file is asynchronous and `resolveUrl` is not.
  // The first learns which assets the note refers to; the second renders with
  // them already read. Rendering twice costs nothing next to the file reads.
  // A file named alone is looked for anywhere in the vault, so the same path asked for both ways may be two files.
  const key = (place: AssetPlace): string => JSON.stringify(place)
  const wanted = new Map<string, AssetPlace>()
  const options = { attachmentsFolder, embeds, notePath: note.relPath, outputs }
  markdownToHtml(markdown, {
    ...options,
    resolveUrl: (place) => {
      wanted.set(key(place), place)
      return place.path
    }
  })

  const resolved = new Map<string, string>()
  const beside = new Map<string, string>()
  if (vaultPath) {
    for (const [asked, place] of wanted) {
      const asset = await inlineAsset(vaultPath, await fileFinder(place, attachmentsFolder))
      if ('url' in asset) resolved.set(asked, asset.url)
      else beside.set(asked, asset.beside)
    }
  }
  const files = namesBeside([...beside.values()])
  for (const [asked, file] of beside) resolved.set(asked, hrefBeside(filesFolder, files.get(file)!))

  const { html } = markdownToHtml(markdown, {
    ...options,
    resolveUrl: (place) => resolved.get(key(place)) ?? place.path
  })
  const body = await withFiguresDrawn(mathAsMathml(html, markdown))
  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(note.title)}</title>
<style>${HTML_CSS}${body.css}</style>
</head>
<body>
<h1>${note.icon ? `${escapeHtml(note.icon)} ` : ''}${escapeHtml(note.title)}</h1>
<p class="meta">${escapeHtml(note.relPath)} · edited ${escapeHtml(edited)}</p>
${body.html}
</body>
</html>`
  return { html: page, files }
}

/** A figure to draw, or a frame of HTML a block sent, which is made as tall as what it holds. */
const FIGURE = /<figure class="md-(?:mermaid|svg|viz)"|<iframe class="md-output__html"/

/**
 * A page's figures drawn, which only a page can do: they had gone out as their source (decision 662). Should drawing
 * fail, the source still reads.
 */
async function withFiguresDrawn(html: string): Promise<DrawnPage> {
  if (!FIGURE.test(html)) return { html, css: '' }
  try {
    return await drawFigures(html)
  } catch {
    return { html, css: '' }
  }
}

async function askWhereToSave(
  defaultName: string,
  filters: Electron.FileFilter[]
): Promise<string | null> {
  const win = BrowserWindow.getFocusedWindow()
  const options: Electron.SaveDialogOptions = {
    title: 'Export',
    defaultPath: path.join(app.getPath('downloads'), defaultName),
    filters
  }
  const result = win
    ? await dialog.showSaveDialog(win, options)
    : await dialog.showSaveDialog(options)
  return result.canceled || !result.filePath ? null : result.filePath
}

export async function exportMarkdown(note: Note): Promise<string | null> {
  const target = await askWhereToSave(`${note.title}.md`, [
    { name: 'Markdown', extensions: ['md'] }
  ])
  if (!target) return null
  await fs.writeFile(target, note.content, 'utf8')
  return target
}

export async function exportHtml(
  note: Note,
  vaultPath: string | null,
  outputs: BlockOutput[] = []
): Promise<string | null> {
  const target = await askWhereToSave(`${note.title}.html`, [
    { name: 'HTML', extensions: ['html'] }
  ])
  if (!target) return null
  const folder = filesFolderOf(target)
  const page = await noteToHtmlDocument(note, vaultPath, path.basename(folder), outputs)
  await fs.writeFile(target, page.html, 'utf8')
  if (page.files.size > 0) await fs.mkdir(folder, { recursive: true })
  for (const [from, name] of page.files) await fs.copyFile(from, path.join(folder, name))
  return target
}

/** Millimetres to inches, which is the only unit `printToPDF` margins speak. */
const MM_PER_INCH = 25.4

/**
 * Where each heading marker ended up, or `null` if the answer is not credible.
 *
 * Page attribution is read back out of the PDF, which is a best-effort business
 * — so the result is checked before it is trusted: every heading accounted for,
 * numbered contiguously from zero, and running forwards through the document.
 * A contents page with no numbers is a small disappointment; one with wrong
 * numbers is a bug the reader discovers on someone else's desk.
 */
async function pagesForMarkers(
  pdf: Buffer,
  headingCount: number
): Promise<Record<number, number> | null> {
  if (headingCount === 0) return null

  let pages: string[]
  try {
    pages = await pageTexts(pdf)
  } catch {
    // The document is already rendered and correct; only the numbers are at
    // stake, so a reader that cannot read it back costs the numbers and
    // nothing else.
    return null
  }
  if (pages.length === 0) return null

  const found: Record<number, number> = {}
  pages.forEach((text, index) => {
    for (const match of text.matchAll(MARKER_RE)) {
      const heading = Number(match[1])
      if (found[heading] === undefined) found[heading] = index + 1
    }
  })

  const seen = Object.keys(found).map(Number).sort((a, b) => a - b)
  if (seen.length !== headingCount) return null
  if (seen.some((heading, i) => heading !== i)) return null
  // Headings appear in document order, so their pages must not go backwards.
  for (let i = 1; i < headingCount; i++) {
    if (found[i] < found[i - 1]) return null
  }
  return found
}

/**
 * Render to PDF through the hidden print window.
 *
 * Two passes, when there is a contents page to number. Chromium supports
 * neither `target-counter()` nor page-margin boxes, so the only way to know
 * which page a heading landed on is to lay the document out and look. The first
 * pass draws the contents with fixed-width placeholders — so the second pass
 * paginates identically — and stamps an invisible marker beside each heading;
 * the second pass draws the real numbers in their place.
 *
 * If the markers cannot be read back, the first pass is what gets saved. It is
 * a complete document either way; only the page numbers are missing.
 */
export async function exportPdf(
  note: Note,
  options: PdfExportOptions,
  outputs: BlockOutput[] = []
): Promise<string | null> {
  const target = await askWhereToSave(`${note.title}.pdf`, [{ name: 'PDF', extensions: ['pdf'] }])
  if (!target) return null

  const pdf = await renderPdf(note, options, outputs)
  await fs.writeFile(target, pdf)
  return target
}

async function renderPdf(note: Note, options: PdfExportOptions, outputs: BlockOutput[]): Promise<Buffer> {
  const payload = { ...(await buildPayload(note, options)), outputs }
  const print = printer(note.title, options)

  const first = await renderToPdf(payload, print)
  if (!options.toc) return first.pdf

  const pages = await pagesForMarkers(first.pdf, first.headings.length)
  if (!pages) return first.pdf

  const pageNumbers: Record<string, number> = {}
  first.headings.forEach((heading, i) => {
    if (pages[i] !== undefined) pageNumbers[heading.id] = pages[i]
  })

  const second = await renderToPdf({ ...payload, pageNumbers }, print)
  return second.pdf
}

/**
 * The `printToPDF` call, with the page furniture.
 *
 * The header and footer land on every page, the cover included. Chromium draws
 * them into the printer's margin box and offers no way to address one page, so
 * short of printing the cover separately and joining two PDFs — which needs a
 * PDF writer this app does not carry — a title line on the cover is the cost of
 * having page numbers on the other forty.
 */
function printer(
  title: string,
  options: PdfExportOptions
): (contents: Electron.WebContents) => Promise<Buffer> {
  const inches = options.margin / MM_PER_INCH
  // Templates inherit nothing from the page, down to the font size — left
  // unset, Chromium renders them at a default that is far too small to read.
  const chrome = `
    font-family: -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif;
    font-size: 8px; color: #8a8880; width: 100%;
    padding: 0 ${options.margin}mm;
  `
  return (contents) =>
    contents.printToPDF({
      printBackground: true,
      pageSize: options.pageSize,
      margins: {
        top: inches,
        bottom: inches,
        left: inches,
        right: inches
      },
      displayHeaderFooter: options.headerFooter,
      headerTemplate: `<div style="${chrome} text-align: right;">${escapeHtml(title)}</div>`,
      footerTemplate: `<div style="${chrome} text-align: center;"><span class="pageNumber"></span></div>`,
      // Real sidebar bookmarks, built from the document's headings.
      generateDocumentOutline: true
    })
}

/**
 * Everything the print window needs, resolved here.
 *
 * Embeds are pulled in main because only main can see the vault — the print
 * window is given the markdown it needs and no way to ask for more.
 */
async function buildPayload(note: Note, options: PdfExportOptions): Promise<PrintPayload> {
  const frontmatter = note.frontmatter as Record<string, unknown>
  const subtitle = frontmatter.subtitle ?? frontmatter.description ?? frontmatter.summary

  return {
    title: note.title,
    icon: note.icon,
    relPath: note.relPath,
    // The page prints the title above the note, or on its cover (decision 208).
    markdown: withoutTitleHeading(note.content, note.title),
    embeds: await resolveEmbeds(note),
    outputs: [],
    attachmentsFolder: (await loadSettings()).attachmentsFolder,
    subtitle: typeof subtitle === 'string' && subtitle.trim() ? subtitle.trim() : null,
    author: options.author || (typeof frontmatter.author === 'string' ? frontmatter.author : ''),
    vaultName: vaultLabel(),
    edited: new Date(note.mtime).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    }),
    options
  }
}

/** Set by `registerIpc`, which owns the vault this module must not import. */
let embedSource: ((target: string) => Promise<string | null>) | null = null
let vaultLabel: () => string = () => 'Stone'
type FileFinder = (place: AssetPlace, attachmentsFolder: string) => Promise<string>
let fileFinder: FileFinder = async (place) => place.path

export function configureExport(deps: {
  findFile: FileFinder
  readEmbed: (target: string) => Promise<string | null>
  vaultName: () => string
}): void {
  fileFinder = deps.findFile
  embedSource = deps.readEmbed
  vaultLabel = deps.vaultName
}

async function resolveEmbeds(note: Note): Promise<Record<string, string>> {
  if (!embedSource) return {}
  const out: Record<string, string> = {}
  for (const target of note.embeds) {
    const key = target.split('#')[0]
    if (out[key] !== undefined) continue
    const content = await embedSource(key)
    if (content !== null) out[key] = stripFrontmatter(content)
  }
  return out
}

/** Export the whole vault as a folder, preserving the tree: the notes and every file they show. */
export async function exportVault(
  vaultPath: string
): Promise<{ folder: string; count: number; files: number; failed: string[] } | null> {
  const win = BrowserWindow.getFocusedWindow()
  const result = win
    ? await dialog.showOpenDialog(win, {
        title: 'Choose a folder to export into',
        properties: ['openDirectory', 'createDirectory'],
        buttonLabel: 'Export here'
      })
    : await dialog.showOpenDialog({ properties: ['openDirectory', 'createDirectory'] })
  if (result.canceled || result.filePaths.length === 0) return null

  // Today where Stone runs, not in UTC, which in an evening west of Greenwich is already tomorrow (decision 193).
  const stamp = toISODate(new Date())
  const folder = path.join(result.filePaths[0], `${path.basename(vaultPath)} ${stamp}`)
  await fs.mkdir(folder, { recursive: true })

  const { notes, files, failed } = await copyVault(vaultPath, folder)
  return { folder, count: notes, files, failed }
}

export async function revealExport(filePath: string): Promise<void> {
  shell.showItemInFolder(filePath)
}
