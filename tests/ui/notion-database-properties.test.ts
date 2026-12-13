/**
 * Only a Notion database's pages have properties (PROGRESS.md decision 501): a plain page opening "Goal: finish the
 * report" lost that line from its body to its frontmatter, read as a property.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, writeVault } from './ctl'

const { dir, vault } = newSession()
const exported = path.join(dir, 'exported')
const TASKS = 'Tasks 0123456789abcdef0123456789abcde3'

beforeAll(() => {
  writeVault(exported, {
    'Notes 0123456789abcdef0123456789abcde1.md': '# Notes\n\nGoal: finish the report\n\nMore words.\n',
    'Home 0123456789abcdef0123456789abcde2.md': '# Home\n\nWelcome.\n',
    [`${TASKS}.md`]: '# Tasks\n\nThe list.\n',
    [`${TASKS}.csv`]: 'Name,Status\nRow one,Done\n',
    [`${TASKS}/Row one 0123456789abcdef0123456789abcde4.md`]: '# Row one\n\nStatus: Done\n\nDetails.\n'
  })
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const read = (...parts: string[]): string => fs.readFileSync(path.join(vault, 'Imported', ...parts), 'utf8')

describe('a Notion page’s properties (decision 501)', () => {
  it('are read for a database’s page, and a plain page keeps its first line', () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(exported))
    ok(dir, 'eval', "window.stone.importer.run('notion', 'Imported')")
    expect(read('Notes.md')).toMatch(/^Goal: finish the report\n\nMore words\.\n/)
    expect(read('Tasks', 'Row one.md')).toMatch(/^---\nstatus: Done\n---\n\nDetails\.\n/)
  })
})
