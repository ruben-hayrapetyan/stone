/**
 * Following a link to a PDF or a canvas never makes a note named after it (PROGRESS.md decision 323). `[[paper.pdf]]`
 * said "Creating "paper.pdf"." and made a note of that name beside the PDF. A canvas opens in the canvas view since
 * decision 485.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Reading.md': '# Reading\n\nSee [[paper.pdf]] and [[Board.canvas]].\n',
    'paper.pdf': '%PDF-1.4\n',
    'Board.canvas': '{"nodes":[],"edges":[]}'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Report {
  events: { toasts: { message: string }[]; external: unknown[] }
}

const notesNamed = (name: string): string[] =>
  (fs.readdirSync(vault, { recursive: true }) as string[]).filter((file) => path.basename(file) === name)

describe('following a link to a file that is not a note (decision 323)', () => {
  it('opens the file and makes no note of it', async () => {
    await until(() => ok(dir, 'eval', 'window.stone.notes.list()').value as unknown[], (notes) => notes.length >= 1)
    const pdf = ok(dir, 'call', 'openTarget', JSON.stringify('paper.pdf')) as Report
    const canvas = ok(dir, 'call', 'openTarget', JSON.stringify('Board.canvas')) as Report
    // A PDF opens as its card does, since decision 371.
    expect(pdf.events.toasts).toEqual([])
    expect(pdf.events.external).toEqual([{ kind: 'openPath', target: expect.stringMatching(/[\\/]paper\.pdf$/) }])
    expect(canvas.events.toasts).toEqual([])
    expect(await until(() => ok(dir, 'state', 'view').view as string, (view) => view === 'canvas')).toBe('canvas')
    expect([...notesNamed('paper.pdf.md'), ...notesNamed('Board.canvas.md')]).toEqual([])
  })

  it('still makes a note for a name a note may have', async () => {
    ok(dir, 'call', 'openTarget', JSON.stringify('Node.js'))
    expect(await until(() => notesNamed('Node.js.md'), (found) => found.length === 1, 5000)).toHaveLength(1)
  })
})
