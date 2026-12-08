/**
 * A note changed outside Stone while it is open (decision 130). The editor
 * handed every change of its text back to the store as an edit, the one that
 * showed the new copy from disk included: the note was marked unsaved and
 * written again, a second outside change in that time was saved over and
 * reported as a conflict, and a preview tab was kept open.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const NOTES = {
  'Shown.md': 'Before the change.\n',
  'Twice.md': 'Before both changes.\n',
  'Preview.md': 'A note only previewed.\n'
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
