/**
 * The trash says where each entry came from (PROGRESS.md decision 511). It listed a deleted note by its name alone,
 * so two notes named "Bob" from different folders looked alike there, though each is restored to its own folder.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { listTrash, trashFolder, trashNote } from '../../src/main/vault/trash'

let vault: string

beforeEach(() => {
  vault = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-trash-origins-'))
})

afterEach(() => {
  fs.rmSync(vault, { recursive: true, force: true })
})

function write(files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(vault, rel)), { recursive: true })
    fs.writeFileSync(path.join(vault, rel), content)
  }
}

const NOON = new Date('2026-11-30T12:00:00Z')
const LATER = new Date('2026-11-30T13:00:00Z')

describe('where a trashed entry came from (decision 511)', () => {
  it('is the folder of each of two notes of the same name', async () => {
    write({ 'Work/People/Bob.md': 'work', 'Home/Bob.md': 'home' })
    await trashNote(vault, path.join(vault, 'Work/People/Bob.md'), NOON)
    await trashNote(vault, path.join(vault, 'Home/Bob.md'), LATER)
    const listed = await listTrash(vault)
    expect(listed.map(({ title, from }) => [title, from])).toEqual([
      ['Bob', 'Home'],
      ['Bob', 'Work/People']
    ])
  })

  it('is empty for a note from the vault’s top, and the parent for a folder', async () => {
    write({ 'Top.md': 'top', 'Work/2025/Plan.md': 'plan' })
    await trashNote(vault, path.join(vault, 'Top.md'), NOON)
    await trashFolder(vault, 'Work/2025', LATER)
    const listed = await listTrash(vault)
    expect(listed.map(({ title, from }) => [title, from])).toEqual([
      ['2025', 'Work'],
      ['Top', '']
    ])
  })

  it('is unknown for an entry the trash has no record of', async () => {
    write({ '.trash/Lost 2026-11-30T12-00-00.md': 'lost', '.trash/Blank 2026-11-30T11-00-00.md': 'blank' })
    fs.writeFileSync(path.join(vault, '.trash/Blank 2026-11-30T11-00-00.md.origin'), ' \n')
    const listed = await listTrash(vault)
    expect(listed.map(({ title, from }) => [title, from])).toEqual([
      ['Lost', null],
      ['Blank', null]
    ])
  })
})
