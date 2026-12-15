/**
 * A PDF's Split button opens the note last in front beside the PDF, to write about it, as its tip says, or a new note
 * when no note has been in front (PROGRESS.md decision 668, the fourth audit's tabs-windows 15; the user chose this).
 * It split the editor, so the new split showed the same PDF at page 1, with nothing to write in.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const PDF = '%PDF-1.4\n%%EOF\n'
const split = 'label=Open beside this, to write about it'

/** A library folder holding the PDF, which is where a document opens from, then the PDF opened. */
async function openPdf(dir: string, opts = '{}'): Promise<void> {
  const papers = path.join(dir, 'papers')
  fs.mkdirSync(papers, { recursive: true })
  fs.writeFileSync(path.join(papers, 'spec.pdf'), PDF)
  ok(dir, 'dialogs', '--answer', JSON.stringify(papers))
  ok(dir, 'run', 'library-add-folder')
  await until(() => ok(dir, 'state', 'documents').documents as unknown[], (docs) => docs.length > 0, 20_000)
  ok(dir, 'call', 'openDocument', JSON.stringify(path.join(papers, 'spec.pdf')), opts)
}

interface Pane { tabs: { relPath: string }[]; active: number }
/** What each split shows in front, a document by its file name. */
const shown = (dir: string): string[] =>
  (ok(dir, 'state', 'panes').panes as Pane[]).map((pane) =>
    pane.tabs[pane.active]?.relPath.replace(/^doc:.*\//, 'doc:')
  )

describe('a PDF’s Split button (decision 668)', () => {
  const { dir, vault } = newSession()

  beforeAll(async () => {
    writeVault(vault, { 'Lecture.md': '# Lecture\n\nRead [[spec.pdf]].\n', 'Other.md': '# Other\n' })
    ok(dir, 'launch', '--vault', vault)
    ok(dir, 'call', 'openNote', '"Other.md"')
    ok(dir, 'call', 'openNote', '"Lecture.md"')
    await until(() => ok(dir, 'state').activeRelPath as string, (rel) => rel === 'Lecture.md')
    await openPdf(dir, '{"newTab":true}')
  }, 120_000)

  afterAll(() => {
    ctl(dir, 'quit')
  })

  it('opens the note last in front beside the PDF, and keeps the PDF', async () => {
    ok(dir, 'wait', split)
    ok(dir, 'click', split)
    expect(await until(() => shown(dir), (panes) => panes.length === 2).catch(() => shown(dir))).toEqual([
      'doc:spec.pdf', 'Lecture.md'
    ])
  })
})

describe('a PDF’s Split button with no note in front before (decision 668)', () => {
  const { dir, vault } = newSession()

  beforeAll(async () => {
    ok(dir, 'launch', '--vault', vault)
    await openPdf(dir)
  }, 120_000)

  afterAll(() => {
    ctl(dir, 'quit')
  })

  it('makes a new note, named as asked, and opens it beside the PDF', async () => {
    ok(dir, 'wait', split)
    ok(dir, 'click', split)
    ok(dir, 'wait', 'css=.textprompt input, [role=dialog] input')
    ok(dir, 'type', 'About spec\n')
    expect(await until(() => shown(dir), (panes) => panes.length === 2).catch(() => shown(dir))).toEqual([
      'doc:spec.pdf', 'Notes/About spec.md'
    ])
  })
})
