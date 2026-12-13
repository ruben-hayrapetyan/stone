/**
 * Two files in one folder written at once each get their own text (PROGRESS.md decision 470). A note or a board is
 * written to a temporary file beside it and then moved into place, and that file was named by the process and the
 * millisecond alone: two written in the same millisecond, as every note waiting to be saved is before a quit or a
 * move, shared it, so one could take the other's text and the other's write failed. A temporary folder.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { writeNoteAtomic } from '../../src/main/vault/fs'
import { writeCanvas } from '../../src/main/canvas'
import type { CanvasData } from '../../src/shared/types'

let root: string

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-writes-at-once-'))
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

const read = (name: string): string => fs.readFileSync(path.join(root, name), 'utf8')
const leftovers = (): string[] => fs.readdirSync(root).filter((name) => name.endsWith('.tmp'))

describe('files in one folder written at once (decision 470)', () => {
  it('give each note its own text, with no write failing', async () => {
    const names = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta']
    const writes = names.map((name) => writeNoteAtomic(path.join(root, `${name}.md`), `# ${name}\n`))
    expect((await Promise.allSettled(writes)).filter((result) => result.status === 'rejected')).toEqual([])
    for (const name of names) expect(read(`${name}.md`)).toBe(`# ${name}\n`)
    expect(leftovers()).toEqual([])
  })

  it('give each board its own cards', async () => {
    const board = (id: string): CanvasData => ({
      nodes: [{ id, type: 'text', text: id, x: 0, y: 0, width: 10, height: 10 }],
      edges: []
    })
    const names = ['One', 'Two', 'Three', 'Four']
    for (const name of names) fs.writeFileSync(path.join(root, `${name}.canvas`), '{"nodes":[],"edges":[]}\n')
    const writes = names.map((name) => writeCanvas(root, `${name}.canvas`, board(name)))
    expect((await Promise.allSettled(writes)).filter((result) => result.status === 'rejected')).toEqual([])
    for (const name of names) expect(JSON.parse(read(`${name}.canvas`)).nodes[0].id).toBe(name)
    expect(leftovers()).toEqual([])
  })
})
