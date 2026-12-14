/**
 * A view's unsaved changes stay with it while Stone runs, until saved or discarded (PROGRESS.md decision 575, the
 * user's answer to the third audit's canvas-views 13). Switching to another view, or away from the views and back,
 * dropped them without a word: a view made a board, grouped and filtered was a table again.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const VIEW = { icon: 'V', kind: 'table', source: 'notes', folder: '', filters: [], sorts: [], groupBy: null }

beforeAll(() => {
  writeVault(vault, { 'Alpha.md': '---\nstatus: Doing\n---\n\nAlpha.\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'saveView', JSON.stringify({ ...VIEW, id: 'all', name: 'All', columns: ['title'] }))
  ok(dir, 'call', 'saveView', JSON.stringify({ ...VIEW, id: 'other', name: 'Other', columns: ['title'] }))
  ok(dir, 'call', 'setActiveView', JSON.stringify('all'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const kind = (): string =>
  evalIn<string>("document.querySelector('.dbview__kind[aria-pressed=\"true\"]')?.getAttribute('aria-label') ?? ''")
const unsavedTabs = (): string[] =>
  evalIn<string[]>(
    "[...document.querySelectorAll('.dbview__tab')].filter((tab) => tab.querySelector('.dbview__unsaved'))" +
      '.map((tab) => tab.textContent.trim())'
  )
/** A view's tab, found by its name, which is the tab's own text beside its icon. */
const tab = (name: string): string => {
  const find = `[...document.querySelectorAll('.dbview__tab')].find((t) => t.textContent.includes('${name}'))`
  evalIn(`${find}.dataset.tab = '${name}'`)
  return `css=.dbview__tab[data-tab="${name}"]`
}
const saveShown = (): boolean =>
  evalIn<boolean>("[...document.querySelectorAll('.dbview__tools .btn')].some((b) => b.textContent === 'Save view')")

describe('the unsaved changes to a view (third audit, canvas-views 13)', () => {
  it('stay with it when another view is shown and it is shown again, and its tab is marked', async () => {
    ok(dir, 'run', 'view-views')
    await until(kind, (pressed) => pressed === 'Table', 15_000)
    ok(dir, 'click', 'css=.dbview__kind[aria-label="Board"]')
    expect(unsavedTabs()).toEqual(['VAll'])
    ok(dir, 'click', tab('Other'))
    await until(kind, (pressed) => pressed === 'Table')
    expect(saveShown()).toBe(false)
    ok(dir, 'click', tab('All'))
    expect(await until(kind, (pressed) => pressed === 'Board', 3000).catch(kind)).toBe('Board')
    expect(saveShown()).toBe(true)
  })

  it('stay with it when the views are left and come back', async () => {
    ok(dir, 'run', 'view-notes')
    ok(dir, 'run', 'view-views')
    expect(await until(kind, (pressed) => pressed !== '', 15_000)).toBe('Board')
    expect(unsavedTabs()).toEqual(['VAll'])
  })

  it('go when discarded, and the view is as it was saved', async () => {
    ok(dir, 'click', 'css=.dbview__tools >> text=Discard')
    await until(kind, (pressed) => pressed === 'Table', 3000)
    expect(unsavedTabs()).toEqual([])
    expect(saveShown()).toBe(false)
  })

  it('of a new view keep it among the tabs until it is saved', async () => {
    ok(dir, 'click', 'label=New view')
    ok(dir, 'press', 'Escape')
    ok(dir, 'click', tab('Other'))
    await until(kind, (pressed) => pressed === 'Table')
    expect(unsavedTabs()).toEqual(['🗂️Untitled view'])
  })
})
