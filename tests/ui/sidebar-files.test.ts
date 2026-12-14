/**
 * The sidebar is the vault's files (PROGRESS.md decision 118). It had four
 * tabs: Pages, Recent (the same notes by last edit, which quick open and the
 * start page already list), Tags (a tree that filtered Pages, while a tag
 * clicked in a note only said to go there) and Docs (a library of PDFs,
 * named like the help panel). Tags now open where they are used, and the
 * library is a section of its own once a folder of documents is added.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const papers = path.join(dir, 'papers')

beforeAll(() => {
  writeVault(vault, {
    'Garden.md': '# Garden\n\nTomatoes #plants and #outside.\n',
    'Balcony.md': '# Balcony\n\nBasil #plants\n',
    'Errands.md': '# Errands\n\nPost office #outside\n'
  })
  fs.mkdirSync(papers, { recursive: true })
  fs.writeFileSync(path.join(papers, 'Soil study.pdf'), '%PDF-1.4\n%%EOF\n')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const view = (): string => ok(dir, 'state', 'view').view as string
const query = (): string => ok(dir, 'state', 'searchQuery').searchQuery as string
const hitNotes = (): string[] => evalIn("[...document.querySelectorAll('.hit .hit__path')].map((p) => p.textContent).sort()")
const onDisk = (rel: string): string => fs.readFileSync(path.join(vault, rel), 'utf8')

/** Answers the prompt with this title; prompts can follow one another at once, so it waits for the one named. */
async function answerPrompt(title: string, text: string): Promise<void> {
  await until(() => evalIn<string>("document.querySelector('.modal--prompt')?.innerText ?? ''"), (shown) => shown.includes(title))
  ok(dir, 'press', 'Mod+a')
  ok(dir, 'type', text)
  ok(dir, 'press', 'Enter')
}

describe('the sidebar', () => {
  it('is the file tree, with no tabs above it', async () => {
    await until(() => evalIn<boolean>("document.querySelector('.sidebar [role=tree]') !== null"), (shown) => shown)
    expect(evalIn<boolean>("document.querySelector('.sidebar [role=tablist]') === null")).toBe(true)
    expect(evalIn<string>("document.querySelector('.sidebar').innerText")).not.toMatch(/\bRecent\b|\bTags\b|\bDocs\b/)
  })

  it('shows no library until a folder of documents is added', () => {
    expect(evalIn<boolean>("document.querySelector('.sidebar [data-section=library]') === null")).toBe(true)
  })

  it('shows the library as a section of its own once one is', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(papers))
    ok(dir, 'run', 'library-add-folder')
    await until(() => evalIn<string>("document.querySelector('.sidebar [data-section=library]')?.innerText ?? ''"), (text) => text.includes('Soil study'))
    expect(evalIn<string>("document.querySelector('.sidebar [data-section=library] .sidebar__group')?.innerText ?? ''")).toMatch(/library/i)
  })
})

describe('tags', () => {
  it('list every note with a tag when it is clicked in a note', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Garden.md'), '{"keep":true}')
    await until(() => evalIn<boolean>("document.querySelector('.cm-content [data-tag=\"plants\"]') !== null"), (shown) => shown)
    ok(dir, 'click', 'css=.cm-content [data-tag="plants"]')
    await until(view, (v) => v === 'search')
    expect(query()).toBe('tag:plants')
    await until(hitNotes, (notes) => notes.join() === 'Balcony,Garden')
  })

  it('list every note with a tag when its chip under the title is clicked', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Errands.md'), '{"keep":true}')
    await until(() => evalIn<boolean>("[...document.querySelectorAll('.note__subline .tagchip')].some((c) => c.textContent === 'outside')"), (shown) => shown)
    ok(dir, 'click', 'css=.note__subline [data-tag="outside"]')
    await until(query, (q) => q === 'tag:outside')
    expect(view()).toBe('search')
  })

  it('open from the palette, offered by how often they are used', async () => {
    ok(dir, 'run', 'show-tag')
    await until(() => evalIn<string[]>("[...document.querySelectorAll('.modal--prompt [role=option], .modal--prompt option')].map((o) => o.textContent || o.value)"), (options) => options.length === 2)
    const options = evalIn<string[]>("[...document.querySelectorAll('.modal--prompt [role=option], .modal--prompt option')].map((o) => o.textContent || o.value)")
    expect(options[0]).toMatch(/^#outside|^#plants/)
    await answerPrompt('Show notes tagged', 'outside')
    await until(query, (q) => q === 'tag:outside')
    await until(hitNotes, (notes) => notes.join() === 'Errands,Garden')
  })

  it('are renamed everywhere from the palette', async () => {
    ok(dir, 'run', 'rename-tag')
    await answerPrompt('Rename which tag?', 'plants')
    await answerPrompt('Rename #plants to', 'flora')
    await until(() => onDisk('Balcony.md'), (text) => text.includes('#flora'))
    expect(onDisk('Garden.md')).toContain('#flora')
  })

  it('are not renamed to a name with a space, which kept only its first word (third audit, files-search 1)', async () => {
    ok(dir, 'run', 'rename-tag')
    await answerPrompt('Rename which tag?', 'outside')
    await answerPrompt('Rename #outside to', 'out doors')
    const error = "document.querySelector('.modal--prompt .modal__error')?.textContent ?? ''"
    expect(await until(() => evalIn<string>(error), (shown) => shown !== '', 3000).catch(() => '')).toBe(
      'A tag takes no spaces, as out-doors.'
    )
    expect(onDisk('Errands.md')).toContain('#outside')
    ok(dir, 'press', 'Escape')
  })
})
