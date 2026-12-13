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
  writeVault(vault, { 'Inbox/First.md': "---\nstatus: 'Done: yes'\nchannel: '#general'\n---\n\nFirst.\n" })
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
