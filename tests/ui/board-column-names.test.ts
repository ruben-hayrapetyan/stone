/**
 * A board names and orders its columns as the table shows the values, and a board grouped by what the file itself
 * says lets no card be dragged (PROGRESS.md decision 588, the third audit's canvas-views 20).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const note = (priority: number, done: boolean, owner: string): string =>
    `---\npriority: ${priority}\ndone: ${done}\nowner: '[[${owner}]]'\n---\n`
  writeVault(vault, {
    'Work/One.md': note(1, true, 'Zed'),
    'Work/Ten.md': note(10, false, 'Anna'),
    'Work/Two.md': note(2, true, 'Anna'),
    'Three.md': note(3, false, 'Zed')
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const groupBy = (property: string): void => {
  const view = { id: 'cols', name: 'Cols', icon: '', kind: 'board', source: 'notes', folder: '' }
  // Only these notes, not the sample notes a new vault starts with.
  const filters = [{ property: 'priority', op: 'not-empty', value: '' }]
  ok(dir, 'call', 'saveView', JSON.stringify({ ...view, filters, sorts: [], groupBy: property, columns: ['title'] }))
}
const headings = (): string[] =>
  ok(dir, 'eval', "[...document.querySelectorAll('.board__head .eyebrow')].map((head) => head.textContent)")
    .value as string[]
const draggable = (): boolean[] =>
  ok(dir, 'eval', "[...document.querySelectorAll('.board__card')].map((card) => card.draggable)").value as boolean[]

describe('a board’s columns (third audit, canvas-views 20)', () => {
  it('run numbers by their value', async () => {
    groupBy('priority')
    ok(dir, 'run', 'view-views')
    expect(await until(headings, (list) => list.length === 4, 15_000)).toEqual(['1', '2', '3', '10'])
  })

  it('name a checkbox Yes and No, and a relation by its note, as the table does', async () => {
    groupBy('done')
    expect(await until(headings, (list) => list.length === 2 && !list.includes('1'), 10_000)).toEqual(['Yes', 'No'])
    groupBy('owner')
    expect(await until(headings, (list) => list.length === 2 && !list.includes('No'), 10_000)).toEqual(['Anna', 'Zed'])
    expect(draggable().every(Boolean)).toBe(true)
  })

  it('name the top of the vault when grouped by folder, and let no card be dragged there', async () => {
    groupBy('folder')
    const shown = await until(headings, (list) => list.includes('Work'), 10_000)
    expect([...shown].sort()).toEqual(['Vault root', 'Work'])
    expect(draggable().some(Boolean)).toBe(false)
  })
})
