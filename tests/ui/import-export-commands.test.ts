/**
 * Import and export are commands, in the palette and the File menu (PROGRESS.md decision 609, the third audit's
 * import-clip 24 and editor 25, built as the user chose on 2026-12-14). Importing was only in Settings › Import and
 * export, and exporting a note as Markdown or HTML only under the note's More actions › Export as.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = path.join(dir, 'exported')
const from = path.join(dir, 'to-import')

beforeAll(() => {
  writeVault(vault, { 'Plan.md': '# Plan\n\nFirst line.\n' })
  writeVault(from, { 'Recipe.md': '# Recipe\n\nFlour.\n' })
  fs.mkdirSync(out, { recursive: true })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', '"Plan.md"')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** The commands the palette lists for what is typed into it. */
async function paletteFor(query: string, count: number): Promise<string[]> {
  ok(dir, 'press', 'Mod+K')
  ok(dir, 'type', query)
  const labels = (): string[] =>
    ok(dir, 'eval', "[...document.querySelectorAll('.palette__label')].map((label) => label.textContent)")
      .value as string[]
  const listed = await until(labels, (shown) => shown.length >= count, 5000).catch(labels)
  ok(dir, 'press', 'Escape')
  return listed
}

const fileMenu = (): string[] =>
  (ok(dir, 'menu').items as { path: string }[]).map((item) => item.path).filter((at) => at.startsWith('File > '))
const written = (file: string): Promise<string> =>
  until(() => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''), (text) => text !== '', 8000)

describe('import and export (third audit, import-clip 24 and editor 25)', () => {
  it('are in the palette', async () => {
    expect(await paletteFor('Import notes', 4)).toEqual(
      expect.arrayContaining([
        'Import notes from Notion',
        'Import notes from Evernote',
        'Import notes from Apple Notes',
        'Import notes from a Markdown folder'
      ])
    )
    expect(await paletteFor('Export this note as', 3)).toEqual(
      expect.arrayContaining(['Export this note as Markdown', 'Export this note as HTML', 'Export this note as a PDF'])
    )
  })

  it('are in the File menu, imports under Import', () => {
    expect(fileMenu()).toEqual(
      expect.arrayContaining([
        'File > Import > Notion…',
        'File > Import > Evernote…',
        'File > Import > Apple Notes…',
        'File > Import > Markdown folder…',
        'File > Export this note as Markdown',
        'File > Export this note as HTML'
      ])
    )
  })

  it('export the note as Markdown and as HTML from the File menu', async () => {
    await until(() => ok(dir, 'state', 'activeRelPath').activeRelPath, (open) => open === 'Plan.md')
    ok(dir, 'dialogs', '--answer', JSON.stringify(path.join(out, 'Plan.md')))
    ok(dir, 'menu', 'File > Export this note as Markdown')
    expect(await written(path.join(out, 'Plan.md'))).toContain('First line.')
    ok(dir, 'dialogs', '--answer', JSON.stringify(path.join(out, 'Plan.html')))
    ok(dir, 'menu', 'File > Export this note as HTML')
    expect(await written(path.join(out, 'Plan.html'))).toContain('First line.')
  })

  it('import a folder of Markdown from the File menu', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(from))
    ok(dir, 'menu', 'File > Import > Markdown folder…')
    expect(await written(path.join(vault, 'Imported/Markdown/Recipe.md'))).toContain('Flour.')
  })
})
