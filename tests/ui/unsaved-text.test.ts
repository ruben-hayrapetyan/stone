/**
 * Typing the app has not saved yet, against everything else that writes the
 * note or puts its file back in the editor (decision 129). Each scenario lands
 * a keystroke at the moment that lost it: while a property's save was on its
 * way, while the note was being renamed, just before an earlier version was
 * restored, as a second split opened the note, and just before the note was
 * moved to the trash or its tab closed (decision 132).
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const BOARD = 'Board.md'
const BOARD_TEXT = '---\nstatus: todo\n---\n\nThe body.\n'
const TITLE = 'Title.md'
const TITLE_TEXT = 'Before the rename.\n'
const VERSIONS = 'Versions.md'
const FIRST = 'The first version.\n'
const SECOND = 'The second version.\n'
const TYPED = 'Typed and not yet saved.\n'
const SPLIT = 'Split.md'
const SPLIT_TEXT = 'Open in two splits.\n'
const DOOMED = 'Doomed.md'
const DOOMED_TEXT = 'About to be deleted.\n'
const CLOSED = 'Closed.md'
const CLOSED_TEXT = 'About to be closed.\n'

beforeAll(() => {
  writeVault(vault, {
    [BOARD]: BOARD_TEXT,
    [TITLE]: TITLE_TEXT,
    [VERSIONS]: FIRST,
    [SPLIT]: SPLIT_TEXT,
    'Other.md': 'Another note.\n',
    [DOOMED]: DOOMED_TEXT,
    [CLOSED]: CLOSED_TEXT
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  content: string
  dirty: boolean
}
const doc = (note: string): Doc => ok(dir, 'doc', note) as Doc
const onDisk = (note: string): string | null => {
  const file = path.join(vault, note)
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null
}
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

async function open(note: string, text: string): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(note), '{"keep":true}')
  await until(() => doc(note).content, (content) => content === text, 10_000)
}

describe('typing not yet saved', () => {
  it('keeps a keystroke that lands while a property changed from a database view is being saved', async () => {
    await open(BOARD, BOARD_TEXT)
    evalIn(`(async () => {
      const control = window.__stoneControl
      const changing = control.invoke('call', ['setNoteProperty', [${JSON.stringify(BOARD)}, 'status', 'done', 'text']])
      const shown = (await control.invoke('doc', [${JSON.stringify(BOARD)}])).value.content
      const next = shown.replace('The body.', 'The body. Typed.')
      await control.invoke('select', [next.length, next.length, next])
      await changing
      return true
    })()`)
    const both = (text: string | null): boolean => Boolean(text?.includes('status: done') && text.includes('The body. Typed.'))
    await until(() => onDisk(BOARD), both, 10_000)
    expect(both(doc(BOARD).content)).toBe(true)
  })

  it('saves a keystroke that lands while the note is being renamed, under its new name', async () => {
    await open(TITLE, TITLE_TEXT)
    evalIn(`(async () => {
      const control = window.__stoneControl
      const renaming = control.invoke('call', ['renameNote', [${JSON.stringify(TITLE)}, 'Retitled']])
      control.invoke('call', ['setDoc', [${JSON.stringify(TITLE)}, ${JSON.stringify(TYPED)}]])
      await renaming
      return true
    })()`)
    await until(() => onDisk('Retitled.md'), (text) => text === TYPED, 10_000)
    expect(onDisk(TITLE)).toBeNull()
    expect(doc('Retitled.md')).toMatchObject({ content: TYPED, dirty: false })
  })

  it('restores an earlier version over typing not yet saved, and keeps that typing among the versions', async () => {
    await open(VERSIONS, FIRST)
    ok(dir, 'call', 'setDoc', JSON.stringify(VERSIONS), JSON.stringify(SECOND))
    ok(dir, 'call', 'saveDoc', JSON.stringify(VERSIONS))
    const bodies = (): Array<{ id: string; body: string }> =>
      evalIn(`(async () => {
        const kept = await window.stone.backups.list(${JSON.stringify(VERSIONS)})
        return Promise.all(kept.map(async (b) => ({ id: b.id, body: await window.stone.backups.read(${JSON.stringify(VERSIONS)}, b.id) })))
      })()`)
    const first = (await until(bodies, (kept) => kept.some((b) => b.body === FIRST), 10_000)).find((b) => b.body === FIRST)!

    evalIn(`(async () => {
      const control = window.__stoneControl
      control.invoke('call', ['setDoc', [${JSON.stringify(VERSIONS)}, ${JSON.stringify(TYPED)}]])
      await control.invoke('call', ['restoreBackup', [${JSON.stringify(first.id)}]])
      return true
    })()`)
    expect(doc(VERSIONS)).toMatchObject({ content: FIRST, dirty: false })
    expect(onDisk(VERSIONS)).toBe(FIRST)
    expect(bodies().some((b) => b.body === TYPED)).toBe(true)
    // Nothing waiting writes the typing back over the restored version afterwards.
    await new Promise((resolve) => setTimeout(resolve, 1500))
    expect(onDisk(VERSIONS)).toBe(FIRST)
    expect(doc(VERSIONS)).toMatchObject({ content: FIRST, dirty: false })
  })

  it('keeps typing not yet saved when a second split opens the note', async () => {
    await open(SPLIT, SPLIT_TEXT)
    ok(dir, 'call', 'splitPane', '"right"', '"Other.md"')
    await until(() => ok(dir, 'state', 'panes').panes.length, (n) => n === 2)
    evalIn(`(async () => {
      const control = window.__stoneControl
      control.invoke('call', ['setDoc', [${JSON.stringify(SPLIT)}, ${JSON.stringify(TYPED)}]])
      await control.invoke('call', ['openNote', [${JSON.stringify(SPLIT)}, { keep: true, pane: 1 }]])
      return true
    })()`)
    expect(doc(SPLIT).content).toBe(TYPED)
    await until(() => onDisk(SPLIT), (text) => text === TYPED, 10_000)
    const shown = evalIn<string[]>(`[...document.querySelectorAll('.panes__pane .cm-content')].map((content) => content.innerText)`)
    expect(shown).toHaveLength(2)
    for (const text of shown) expect(text).toContain(TYPED.trim())
  })

  // Decision 132: the trash got the copy on disk, so Undo brought back the note without that typing.
  it('moves typing not yet saved to the trash with the note, so Undo brings it back', async () => {
    await open(DOOMED, DOOMED_TEXT)
    evalIn(`(async () => {
      const control = window.__stoneControl
      control.invoke('call', ['setDoc', [${JSON.stringify(DOOMED)}, ${JSON.stringify(TYPED)}]])
      const trashed = (await control.invoke('call', ['deleteNote', [${JSON.stringify(DOOMED)}]])).value
      await control.invoke('call', ['restoreFromTrash', [trashed]])
      return true
    })()`)
    await until(() => onDisk(DOOMED), (text) => text !== null, 10_000)
    expect(onDisk(DOOMED)).toBe(TYPED)
  })

  it('saves typing not yet saved when the note’s tab is closed straight after', async () => {
    await open(CLOSED, CLOSED_TEXT)
    const panes = (ok(dir, 'state', 'panes') as { panes: Array<{ tabs: Array<{ id: string; relPath: string }> }> }).panes
    const pane = panes.findIndex((p) => p.tabs.some((tab) => tab.relPath === CLOSED))
    const tabId = panes[pane].tabs.find((tab) => tab.relPath === CLOSED)!.id
    evalIn(`(async () => {
      const control = window.__stoneControl
      control.invoke('call', ['setDoc', [${JSON.stringify(CLOSED)}, ${JSON.stringify(TYPED)}]])
      await control.invoke('call', ['closeTab', [${pane}, ${JSON.stringify(tabId)}]])
      return true
    })()`)
    await until(() => onDisk(CLOSED), (text) => text === TYPED, 10_000)
  })
})
