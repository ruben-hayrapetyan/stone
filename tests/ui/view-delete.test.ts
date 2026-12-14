/**
 * A saved view is not lost to a double-click or a stray click (third audit, canvas-views 5). "Save view" stood where
 * the trash button stands, so the second click of a double-click on it deleted the view just saved, and Delete view
 * took the view, its filters, sorts and rollups at once, with no word and no Undo.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Projects/Alpha.md': '---\nstatus: Doing\n---\n\nAlpha.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const VIEW = { id: 'v3', name: 'Projects', icon: 'P', kind: 'table', source: 'notes', folder: 'Projects', filters: [] }
/** The saved views, by name and kind, as settings hold them. */
const saved = (): string[] =>
  evalIn<{ name: string; kind: string }[]>('window.stone.settings.get().then((s) => s.savedViews)').map(
    (view) => `${view.name} ${view.kind}`
  )
const toast = (): string => evalIn<string>("document.querySelector('.toast__message')?.textContent ?? ''")

describe('a saved view (third audit, canvas-views 5)', () => {
  it('stays saved when "Save view" is double-clicked', async () => {
    ok(dir, 'call', 'saveView', JSON.stringify({ ...VIEW, sorts: [], groupBy: null, columns: ['title', 'status'] }))
    ok(dir, 'run', 'view-views')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.dbview__kind[aria-label=\"Board\"]'))"), Boolean)
    ok(dir, 'click', 'css=.dbview__kind[aria-label="Board"]')
    // Near its right edge: there the trash button took its place as it went, and took the second click.
    const box = evalIn<{ right: number; top: number; height: number }>(
      "document.querySelector('.dbview__tools .btn--primary').getBoundingClientRect().toJSON()"
    )
    ok(dir, 'click', `${Math.round(box.right - 6)},${Math.round(box.top + box.height / 2)}`, '--double')
    expect(await until(saved, (views) => views.includes('Projects board'), 3000).catch(saved)).toEqual(['Projects board'])
  })

  it('comes back from the Undo that deleting it offers', async () => {
    ok(dir, 'click', 'css=[aria-label="Delete view"]')
    await until(saved, (views) => views.length === 0, 3000)
    expect(await until(toast, (text) => text !== '', 3000)).toBe('Deleted the view “Projects”.')
    ok(dir, 'click', 'css=.toast__action')
    expect(await until(saved, (views) => views.length === 1, 3000).catch(saved)).toEqual(['Projects board'])
    expect(evalIn<string>("document.querySelector('.dbview__tab[aria-selected=\"true\"]')?.textContent ?? ''")).toContain(
      'Projects'
    )
  })
})
