/**
 * A note changed outside Stone while it is open (decision 130). The editor
 * handed every change of its text back to the store as an edit, the one that
 * showed the new copy from disk included: the note was marked unsaved and
 * written again, a second outside change in that time was saved over and
 * reported as a conflict, and a preview tab was kept open. And only the note
 * in front followed such a change (decision 131): one in another split kept
 * its old text, and typing there saved over the change.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTES = {
  'Shown.md': 'Before the change.\n',
  'Twice.md': 'Before both changes.\n',
  'Preview.md': 'A note only previewed.\n',
  'Left.md': 'Left, before.\n',
  'Right.md': 'Right.\n',
  'Back.md': 'Back, before.\n',
  'Front.md': 'Front.\n'
}

beforeAll(() => {
  writeVault(vault, NOTES)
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
const file = (note: string): string => path.join(vault, note)
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function open(note: keyof typeof NOTES, keep = true): Promise<void> {
  ok(dir, 'call', 'openNote', JSON.stringify(note), JSON.stringify({ keep }))
  await until(() => doc(note).content, (content) => content === NOTES[note], 10_000)
}

describe('a note changed outside Stone while it is open', () => {
  it('shows the new text and stays saved, without writing it back', async () => {
    await open('Shown.md')
    fs.writeFileSync(file('Shown.md'), 'Changed outside.\n')
    const written = fs.statSync(file('Shown.md')).mtimeMs
    await until(() => doc('Shown.md').content, (content) => content === 'Changed outside.\n', 10_000)
    const marks: boolean[] = []
    for (let i = 0; i < 8; i++) {
      marks.push(doc('Shown.md').dirty)
      await pause(150)
    }
    expect(marks).toEqual(Array(8).fill(false))
    await pause(500)
    expect(fs.statSync(file('Shown.md')).mtimeMs).toBe(written)
  }, 30_000)

  it('takes a second change made straight after the first, with no conflict', async () => {
    await open('Twice.md')
    fs.writeFileSync(file('Twice.md'), 'The first change.\n')
    await until(() => doc('Twice.md').content, (content) => content === 'The first change.\n', 10_000)
    fs.writeFileSync(file('Twice.md'), 'The second change.\n')
    await until(() => doc('Twice.md').content, (content) => content === 'The second change.\n', 10_000)
    await pause(1500)
    expect(fs.readFileSync(file('Twice.md'), 'utf8')).toBe('The second change.\n')
    expect(fs.readdirSync(vault).filter((name) => name.includes('(conflict '))).toEqual([])
    const toasts = (ok(dir, 'state', 'toasts') as { toasts: Array<{ message: string }> }).toasts
    expect(toasts.filter((toast) => toast.message.includes('changed outside Stone'))).toEqual([])
  }, 30_000)

  it('leaves a preview tab a preview', async () => {
    await open('Preview.md', false)
    const previewed = (): boolean | undefined =>
      (ok(dir, 'state', 'panes') as { panes: Array<{ tabs: Array<{ relPath: string; preview: boolean }> }> }).panes
        .flatMap((pane) => pane.tabs)
        .find((tab) => tab.relPath === 'Preview.md')?.preview
    expect(previewed()).toBe(true)
    fs.writeFileSync(file('Preview.md'), 'Changed while only previewed.\n')
    await until(() => doc('Preview.md').content, (content) => content === 'Changed while only previewed.\n', 10_000)
    await pause(300)
    expect(previewed()).toBe(true)
  }, 30_000)
})

interface Panes {
  panes: Array<{ tabs: Array<{ relPath: string }> }>
}
const panes = (): Panes['panes'] => (ok(dir, 'state', 'panes') as Panes).panes
const paneText = (index: number): string =>
  ok(dir, 'eval', `document.querySelector('.panes__pane[data-pane-index="${index}"] .cm-content')?.innerText ?? ''`).value
const conflictCopies = (): string[] => fs.readdirSync(vault).filter((name) => name.startsWith('Left (conflict '))

describe('a note changed outside Stone while it is open in the split that is not active', () => {
  beforeAll(async () => {
    await open('Left.md')
    ok(dir, 'call', 'splitPane', '"right"')
    ok(dir, 'call', 'openNote', '"Right.md"', '{"keep":true,"pane":1}')
    await until(() => (ok(dir, 'state', 'activeRelPath') as { activeRelPath: string }).activeRelPath, (relPath) => relPath === 'Right.md', 10_000)
  }, 30_000)

  it('shows the change there and leaves the note saved', async () => {
    fs.writeFileSync(file('Left.md'), 'Left, changed outside.\n')
    await until(() => doc('Left.md').content, (content) => content === 'Left, changed outside.\n', 10_000)
    expect(doc('Left.md').dirty).toBe(false)
    await until(() => paneText(0), (text) => text.includes('Left, changed outside.'))
  }, 30_000)

  it('saves typing done there afterwards on top of the change, with no conflict copy', async () => {
    fs.writeFileSync(file('Left.md'), 'Left, changed again.\n')
    await pause(1500)
    ok(dir, 'click', 'css=.panes__pane[data-pane-index="0"] .cm-content >> has=Left')
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' Typed.')
    await until(() => fs.readFileSync(file('Left.md'), 'utf8'), (text) => text.includes('Typed.'), 10_000)
    expect(fs.readFileSync(file('Left.md'), 'utf8')).toBe('Left, changed again. Typed.\n')
    expect(conflictCopies()).toEqual([])
  }, 30_000)

  it('keeps typing not yet saved there, and the change made outside as a conflict copy', async () => {
    ok(dir, 'call', 'focusPane', '1')
    const copiesBefore = conflictCopies().length
    ok(dir, 'call', 'setDoc', '"Left.md"', JSON.stringify('Typed, not yet saved.\n'))
    fs.writeFileSync(file('Left.md'), 'Left, changed while typing.\n')
    await until(conflictCopies, (copies) => copies.length === copiesBefore + 1, 10_000)
    expect(doc('Left.md').content).toBe('Typed, not yet saved.\n')
    expect(fs.readFileSync(file('Left.md'), 'utf8')).toBe('Typed, not yet saved.\n')
    expect(conflictCopies().map((name) => fs.readFileSync(file(name), 'utf8'))).toContain('Left, changed while typing.\n')
  }, 30_000)

  it('names the note in its toast, and says so when the copy has gone before Compare is clicked (decision 168)', async () => {
    const toasts = (): string[] => (ok(dir, 'state', 'toasts').toasts as Array<{ message: string }>).map((toast) => toast.message)
    await until(toasts, (said) => said.some((message) => message.startsWith('“Left” was changed outside Stone')))
    for (const name of conflictCopies()) fs.rmSync(file(name))
    await until(() => ok(dir, 'eval', `document.querySelector('.toast .toast__action') !== null`).value, (shown) => shown === true)
    ok(dir, 'click', 'css=.toast >> text=Compare')
    await until(toasts, (said) => said.some((message) => message.startsWith('The copy “Left (conflict ') && message.endsWith('” is gone, so there is nothing to compare.')), 10_000)
  }, 30_000)
})

describe('a note changed outside Stone while its tab waits behind another', () => {
  it('shows the change once its tab is chosen', async () => {
    ok(dir, 'call', 'openNote', '"Back.md"', '{"keep":true,"pane":1}')
    await until(() => doc('Back.md').content, (content) => content === 'Back, before.\n', 10_000)
    ok(dir, 'call', 'openNote', '"Front.md"', '{"keep":true,"pane":1}')
    await until(() => doc('Front.md').content, (content) => content === 'Front.\n', 10_000)
    fs.writeFileSync(file('Back.md'), 'Back, changed outside.\n')
    await pause(1000)
    ok(dir, 'call', 'focusTab', '1', String(panes()[1].tabs.findIndex((tab) => tab.relPath === 'Back.md')))
    await until(() => paneText(1), (text) => text.includes('Back, changed outside.'), 10_000)
    expect(doc('Back.md')).toMatchObject({ content: 'Back, changed outside.\n', dirty: false })
  }, 30_000)
})
