/**
 * What a window keeps in local storage outlives a quit: the tree's open and
 * closed folders, folded tags and the rest. Each window's session used to be
 * in memory only, so all of it was gone on every launch.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const relaunch = (): void => {
  ctl(dir, 'quit')
  ok(dir, 'launch', '--vault', vault, '--no-build')
}
const folders = (): Record<string, boolean> =>
  evalIn(`Object.fromEntries([...document.querySelectorAll('.sidebar__list .treerow--folder')].map((r) => [r.dataset.path, r.getAttribute('aria-expanded') === 'true']))`)

describe('local storage across a relaunch', () => {
  it('keeps a value written to local storage', async () => {
    evalIn(`localStorage.setItem('stone.test.kept', 'still here'); true`)
    relaunch()
    await until(() => evalIn<string | null>(`localStorage.getItem('stone.test.kept')`), (value) => value === 'still here')
  })

  it('opens the tree with the folders that were open, and only those', async () => {
    await addNotes(dir, vault, { 'Opened/Inside.md': 'inside\n', 'Shut/Inside.md': 'inside\n' })
    ok(dir, 'press', 'Escape')
    await until(() => folders(), (f) => 'Opened' in f && 'Shut' in f)
    const set = async (folder: string, open: boolean): Promise<void> => {
      if (folders()[folder] !== open) ok(dir, 'click', `css=.sidebar__list .treerow--folder >> text=${folder}`)
      await until(() => folders()[folder], (now) => now === open)
    }
    await set('Opened', true)
    await set('Shut', false)

    relaunch()

    await until(() => folders(), (f) => 'Opened' in f && 'Shut' in f)
    // Long enough for a fresh start, which closes every folder and forgets which were closed, to have shown.
    await new Promise((r) => setTimeout(r, 800))
    expect(folders()).toMatchObject({ Opened: true, Shut: false })
  })
})
