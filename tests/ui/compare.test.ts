/**
 * Comparing a note with an earlier version of itself, or with another note
 * (PROGRESS.md decision 99): the changes shown inline in the note, stepping
 * between them, putting one back, and the file on disk keeping exactly that.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

const BEFORE = '# Plan\n\nalpha\nbeta\ngamma\n'
const AFTER = '# Plan\n\nALPHA\nbeta\ngamma\ndelta\n'

beforeAll(async () => {
  ok(dir, 'launch', '--vault', vault)
  await addNotesTo(dir, vault, { 'Plan.md': BEFORE, 'Other.md': '# Plan\n\nalpha\nbeta\n' })
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
  selection: { line: number } | null
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc
const onDisk = (relPath: string): string => readFileSync(path.join(vault, relPath), 'utf8')
const editor = '.panes__pane[data-active="true"] .cm-editor'
const bar = (): string => evalIn(`document.querySelector('${editor} .cm-compare')?.innerText.replace(/\\s+/g, ' ').trim() ?? ''`)
const removed = (): string[] => evalIn(`[...document.querySelectorAll('${editor} .cm-deletedChunk .cm-deletedLine')].map((l) => l.textContent)`)

async function open(relPath: string): Promise<void> {
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => doc(), (d) => d.relPath === relPath && d.content !== null)
}

describe('comparing with an earlier version', () => {
  it('shows what changed since the version, inline, from the Versions panel', async () => {
    await open('Plan.md')
    ok(dir, 'select', '0', '--text', AFTER)
    await until(() => onDisk('Plan.md'), (text) => text === AFTER, 10_000)
    ok(dir, 'call', 'setSidePanel', '"history"')
    await until(() => evalIn<number>('document.querySelectorAll(".version").length'), (n) => n === 1)
    ok(dir, 'click', 'css=.version >> text=Compare')
    await until(bar, (text) => text.startsWith('Comparing with'))
    expect(bar()).toMatch(/2 changes/)
    expect(removed()).toEqual(['alpha'])
  })

  it('steps from one change to the next', async () => {
    ok(dir, 'select', '0')
    ok(dir, 'click', `css=${editor} .cm-compare [aria-label="Next change"]`)
    await until(() => doc().selection?.line, (line) => line === 3)
    ok(dir, 'click', `css=${editor} .cm-compare [aria-label="Next change"]`)
    await until(() => doc().selection?.line, (line) => line === 6)
  })

  it('puts one change back, keeps the rest, and saves exactly that', async () => {
    ok(dir, 'click', `css=${editor} .cm-deletedChunk >> text=Revert`)
    const expected = '# Plan\n\nalpha\nbeta\ngamma\ndelta\n'
    await until(() => doc().content, (text) => text === expected)
    await until(() => onDisk('Plan.md'), (text) => text === expected, 10_000)
    await until(bar, (text) => /1 change\b/.test(text))
  })

  it('ends with Done, leaving the note as it is', async () => {
    ok(dir, 'click', `css=${editor} .cm-compare >> text=Done`)
    await until(bar, (text) => text === '')
    expect(removed()).toEqual([])
    expect(doc().content).toBe('# Plan\n\nalpha\nbeta\ngamma\ndelta\n')
  })
})

describe('comparing with another note', () => {
  it('asks which note from the palette, and shows how this one differs from it', async () => {
    ok(dir, 'run', 'compare-with-note')
    await until(() => evalIn<boolean>('Boolean(document.querySelector(".modal--prompt input"))'), (shown) => shown)
    ok(dir, 'type', 'Other')
    ok(dir, 'press', 'Enter')
    await until(bar, (text) => text.startsWith('Comparing with Other'))
    expect(bar()).toMatch(/1 change\b/)
    ok(dir, 'click', `css=${editor} .cm-compare >> text=Done`)
    await until(bar, (text) => text === '')
  })

  it('says so when the name matches no note, and compares nothing', async () => {
    ok(dir, 'run', 'compare-with-note')
    await until(() => evalIn<boolean>('Boolean(document.querySelector(".modal--prompt input"))'), (shown) => shown)
    ok(dir, 'type', 'Nowhere')
    ok(dir, 'press', 'Enter')
    await until(() => evalIn<string>('document.querySelector(".modal--prompt")?.innerText ?? ""'), (text) => text.includes('No note is called “Nowhere”.'))
    ok(dir, 'press', 'Escape')
    expect(bar()).toBe('')
  })
})
