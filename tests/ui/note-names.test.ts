/**
 * The lists that take you to a note name it as the tree does (PROGRESS.md
 * decision 184). The tree, tabs, palette and quick open name a note by its file
 * (decisions 19 and 28), but the Links and Relations panels, the local graph,
 * the Problems panel and a document's "Linked from" still named it by its first
 * heading: a note `Second.md` headed "# Two" showed as "Two" there, under a
 * link that reads [[Second]], and two notes headed alike looked the same.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const papers = path.join(dir, 'papers')

beforeAll(() => {
  writeVault(vault, {
    'Second.md': '# Two\n',
    'One.md': '---\nparent: "[[Second]]"\n---\n# Heading one\n\nSee [[Second]], [[Second#Gone]] and [[Soil study.pdf]].\n',
    'Plain.md': '# Plain heading\n\nSecond is named here.\n'
  })
  fs.mkdirSync(papers, { recursive: true })
  fs.writeFileSync(path.join(papers, 'Soil study.pdf'), '%PDF-1.4\n%%EOF\n')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const texts = (selector: string): string[] =>
  ok(dir, 'eval', `[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => el.textContent)`).value as string[]

async function showPanelOf(relPath: string, command: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === relPath)
  ok(dir, 'run', command)
}

describe('the lists that take you to a note (decision 184)', () => {
  it('name the notes that link here, and the ones that only mention it, by file', async () => {
    await showPanelOf('Second.md', 'show-links')
    await until(() => texts('.panelrow b'), (names) => names.length >= 2, 10_000)
    expect([...new Set(texts('.panelrow b'))].sort()).toEqual(['One', 'Plain'])
  })

  it('name a related note by file', async () => {
    await showPanelOf('Second.md', 'show-relations')
    await until(() => texts('.relgroup .panelrow b'), (names) => names.length > 0, 10_000)
    expect(texts('.relgroup .panelrow b')).toEqual(['One'])
  })

  it('label the local graph by file', async () => {
    await showPanelOf('Second.md', 'show-local-graph')
    await until(() => texts('svg.localgraph text'), (labels) => labels.length === 2, 10_000)
    expect(texts('svg.localgraph text').sort()).toEqual(['One', 'Second'])
  })

  it('name a note with problems by file', async () => {
    await showPanelOf('One.md', 'show-problems')
    await until(() => texts('.problems__title'), (names) => names.length > 0, 10_000)
    expect(texts('.problems__title')).toEqual(['One'])
  })

  it('name the notes a document is linked from by file', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(papers))
    ok(dir, 'run', 'library-add-folder')
    await until(() => ok(dir, 'state', 'documents').documents as unknown[], (docs) => docs.length > 0, 20_000)
    ok(dir, 'call', 'openDocument', JSON.stringify(path.join(papers, 'Soil study.pdf')))
    await until(() => texts('.docpane__link'), (names) => names.length > 0, 10_000)
    expect(texts('.docpane__link')).toEqual(['One'])
  })
})
