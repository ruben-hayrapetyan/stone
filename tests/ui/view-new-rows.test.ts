/**
 * A note added from a filtered view reads back with the filters' values (PROGRESS.md decision 423). The view wrote
 * them into the new note as typed, so `status is Done: yes` gave a note whose frontmatter did not parse, and
 * `channel is #general` one whose channel YAML read as empty.
 */
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Inbox/First.md': "---\nstatus: 'Done: yes'\nchannel: '#general'\n---\n\nFirst.\n",
    'Projects/Alpha.md': "---\ntags: [project]\ndone: true\nowner: '[[Anna]]'\n---\n\nAlpha.\n",
    'Projects/Beta.md': '---\ndone: false\n---\n\nBeta.\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const promptText = (): string => evalIn("document.querySelector('.modal--prompt')?.innerText ?? ''")

const view = JSON.stringify({
  id: 'inbox',
  name: 'Inbox',
  icon: '',
  kind: 'table',
  source: 'notes',
  folder: 'Inbox',
  filters: [
    { property: 'status', op: 'is', value: 'Done: yes' },
    { property: 'channel', op: 'is', value: '#general' }
  ],
  sorts: [],
  groupBy: null,
  columns: ['status', 'channel']
})

/** The note's frontmatter as YAML reads it, or the error YAML gives. */
const frontmatterOf = (relPath: string): unknown => {
  try {
    return matter(fs.readFileSync(path.join(vault, relPath), 'utf8'), { cache: false } as never).data
  } catch (error) {
    return String(error)
  }
}

describe('a note added from a filtered view (decision 423)', () => {
  it("reads back with the filters' values", async () => {
    ok(dir, 'call', 'saveView', view)
    ok(dir, 'run', 'view-views')
    await until(() => evalIn<number>("document.querySelectorAll('.dbtable tbody tr').length"), (rows) => rows === 1)
    ok(dir, 'click', 'css=.dbview >> text=New')
    await until(promptText, (shown) => shown.includes('New note'))
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'Second')
    ok(dir, 'press', 'Enter')
    const second = path.join(vault, 'Inbox', 'Second.md')
    await until(() => (fs.existsSync(second) ? fs.readFileSync(second, 'utf8') : ''), (text) => text.startsWith('---'))
    expect(frontmatterOf('Inbox/Second.md')).toEqual({ status: 'Done: yes', channel: '#general' })
  })
})

describe('typing in a note added from a filtered view (third audit, canvas-views 3)', () => {
  it('lands in its body, below the frontmatter the view wrote', async () => {
    ok(dir, 'run', 'view-views')
    await until(() => evalIn<number>("document.querySelectorAll('.dbtable tbody tr').length"), (rows) => rows === 2)
    ok(dir, 'click', 'css=.dbview >> text=New')
    await until(promptText, (shown) => shown.includes('New note'))
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'Third')
    ok(dir, 'press', 'Enter')
    await until(() => ok(dir, 'doc').content as string, (text) => text.startsWith('---'))
    ok(dir, 'type', 'Typed later.')
    const third = path.join(vault, 'Inbox', 'Third.md')
    const written = await until(() => fs.readFileSync(third, 'utf8'), (text) => text.includes('Typed later.'), 5000)
    expect(written.startsWith('---\n')).toBe(true)
    expect(frontmatterOf('Inbox/Third.md')).toEqual({ status: 'Done: yes', channel: '#general' })
  })
})

const savedView = (id: string, filters: { property: string; op: string; value: string }[]): string =>
  JSON.stringify({
    ...{ id, name: id, icon: '', kind: 'table', source: 'notes', folder: '' },
    ...{ filters, sorts: [], groupBy: null, columns: ['title'] }
  })
const rowCount = (): number => evalIn<number>("document.querySelectorAll('.dbtable tbody tr').length")
const showView = (id: string): void => {
  ok(dir, 'call', 'setActiveView', JSON.stringify(id))
  ok(dir, 'run', 'view-views')
}

describe('a note added from a view filtered by tag and folder (third audit, canvas-views 14)', () => {
  it('is made in that folder with that tag, and the view still lists it', async () => {
    ok(dir, 'call', 'saveView', savedView('Tagged', [
      { property: 'tag', op: 'is', value: '#project' },
      { property: 'folder', op: 'is', value: 'Projects' }
    ]))
    showView('Tagged')
    await until(rowCount, (rows) => rows === 1)
    ok(dir, 'click', 'css=.dbview >> text=New')
    await until(promptText, (shown) => shown.includes('New note'))
    ok(dir, 'press', 'Mod+a')
    ok(dir, 'type', 'Gamma')
    ok(dir, 'press', 'Enter')
    const gamma = path.join(vault, 'Projects', 'Gamma.md')
    await until(() => (fs.existsSync(gamma) ? fs.readFileSync(gamma, 'utf8') : ''), (text) => text.startsWith('---'))
    expect(frontmatterOf('Projects/Gamma.md')).toEqual({ tags: ['project'] })
    showView('Tagged')
    expect(await until(rowCount, (rows) => rows === 2, 5000).catch(rowCount)).toBe(2)
  })
})

describe("a view's filter on a checkbox or a relation (third audit, canvas-views 16)", () => {
  it('matches the notes whose cells show the value typed', async () => {
    ok(dir, 'call', 'saveView', savedView('Done', [{ property: 'done', op: 'is', value: 'Yes' }]))
    showView('Done')
    expect(await until(rowCount, (rows) => rows === 1, 5000).catch(rowCount)).toBe(1)
    ok(dir, 'call', 'saveView', savedView('Owned', [{ property: 'owner', op: 'is', value: 'Anna' }]))
    showView('Owned')
    expect(await until(rowCount, (rows) => rows === 1, 5000).catch(rowCount)).toBe(1)
  })
})
