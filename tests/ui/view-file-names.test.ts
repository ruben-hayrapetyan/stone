/**
 * A view names its notes by file, as the tree and tabs do (PROGRESS.md decision 508). Its rows and cards showed each
 * note's `title`, its first heading, so `T1.md`, `T1 copy.md` and `T1 copy 2.md`, all headed "# T1", read the same.
 * The `title` property keeps its meaning: a view sorted or filtered by it is unchanged.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Copies/T1.md': '# T1\n\nThe first.\n',
    'Copies/T1 copy.md': '# T1\n\nA copy.\n',
    'Copies/T1 copy 2.md': '# T1\n\nAnother.\n',
    'Swapped/B.md': '# Apple\n\nHeaded A.\n',
    'Swapped/A.md': '# Banana\n\nHeaded B.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const view = (kind: string, folder: string, sorts: object[] = []): string =>
  JSON.stringify({
    id: `${kind}-${folder}`,
    name: `${kind} ${folder}`,
    icon: '',
    kind,
    source: 'notes',
    folder,
    filters: [],
    sorts,
    groupBy: null,
    columns: ['title', 'folder']
  })

const NAMES: Record<string, string> = {
  table: '.dbtable__title',
  board: '.board__card b',
  gallery: '.gallery__card b',
  list: '.dblist__row b',
  timeline: '.timeline__item b'
}

const shown = (kind: string) => (): string[] => {
  const names = `[...document.querySelectorAll(${JSON.stringify(NAMES[kind])})]`
  return ok(dir, 'eval', `${names}.map((name) => name.textContent.trim())`).value as string[]
}

describe('a view’s notes (decision 508)', () => {
  for (const kind of Object.keys(NAMES)) {
    it(`are named by file in a ${kind}`, async () => {
      ok(dir, 'call', 'saveView', view(kind, 'Copies', [{ property: 'title', direction: 'asc' }]))
      ok(dir, 'run', 'view-views')
      const names = await until(shown(kind), (found) => found.length === 3, 15_000)
      expect([...names].sort()).toEqual(['T1', 'T1 copy', 'T1 copy 2'])
    })
  }

  it('are still sorted by their title, which keeps its meaning', async () => {
    ok(dir, 'call', 'saveView', view('table', 'Swapped', [{ property: 'title', direction: 'asc' }]))
    expect(await until(shown('table'), (found) => found.length === 2, 15_000)).toEqual(['B', 'A'])
  })
})
