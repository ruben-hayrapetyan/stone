/**
 * A page of Notion's HTML export, taken in by the Notion import (PROGRESS.md decision 395). Notion draws a to-do's
 * box as an empty `<div>`, so each to-do came in as a plain list item, and whether it was done was lost.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'export')

const todo = (state: 'on' | 'off', text: string): string =>
  `<ul class="to-do-list"><li><div class="checkbox checkbox-${state}"></div> ` +
  `<span class="to-do-children-${state === 'on' ? 'checked' : 'unchecked'}">${text}</span></li></ul>`

beforeAll(() => {
  const page =
    '<html><head><title>Trip</title><style>body { margin: 0 }</style></head><body><article class="page">' +
    `<header><h1 class="page-title">Trip</h1></header><div class="page-body">${todo('on', 'Book')}` +
    `${todo('off', 'Pack')}</div></article></body></html>`
  writeVault(exported, { 'Trip 0123456789abcdef0123456789abcdef.html': page })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a to-do in Notion’s HTML export (decision 395)', () => {
  it('comes in as a task, the ticked ones done', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    expect(note).toContain('- [x] Book\n\n- [ ] Pack')
    const counts = (): { taskCount: number; doneCount: number } | null =>
      ok(dir, 'eval', "window.stone.notes.get('Imported/Trip.md')").value as never
    expect(await until(counts, (found) => found !== null, 15_000)).toMatchObject({ taskCount: 2, doneCount: 1 })
  })
})
