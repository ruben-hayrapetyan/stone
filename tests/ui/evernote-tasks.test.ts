/**
 * An Evernote note's tasks come in where the note shows them (PROGRESS.md decision 363). Evernote 10 keeps a note's
 * tasks beside its content, as `<task>` elements, and the import read only the content, so every task was lost.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-tasks-'))
const enex = path.join(from, 'Trip.enex')

/** A task as Evernote's export writes one. */
const taskXml = (title: string, status: string, weight: string, due = ''): string =>
  `<task><title>${title}</title><created>20261201T100000Z</created><updated>20261201T100000Z</updated>` +
  `<taskStatus>${status}</taskStatus><inNote>true</inNote><taskFlag>false</taskFlag>` +
  `<sortWeight>${weight}</sortWeight>` +
  `<noteLevelID>n-${weight}</noteLevelID><taskGroupNoteLevelID>group-1</taskGroupNoteLevelID>${due}</task>`

beforeAll(() => {
  const place = '<div style="--en-task-group:true; --en-id:group-1;"></div>'
  const content = `<en-note><div>Before we go:</div>${place}</en-note>`
  const due = '<dueDate>20261231T120000Z</dueDate><dueDateUIOption>date_only</dueDateUIOption>'
  const tasks = taskXml('Book the ferry', 'open', 'B', due) + taskXml('Pack the tent', 'completed', 'A')
  const note = `<note><title>Trip</title><content><![CDATA[${content}]]></content>${tasks}</note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an Evernote note’s tasks (decision 363)', () => {
  it('come in where the note shows them, Stone listing each done or open and when it is due', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    expect(note).toContain('Before we go:\n\n- [x] Pack the tent\n- [ ] Book the ferry @2026-12-31')
    // The note names no date of its own, and a task's is not the note's.
    expect(note).not.toContain('date:')
    type Task = { line: number; text: string; status: string; due: string | null }
    const tasks = (): Task[] => ok(dir, 'eval', 'window.stone.tasks.all()').value as Task[]
    const found = await until(tasks, (all) => all.length === 2, 15_000)
    const byLine = [...found].sort((a, b) => a.line - b.line)
    expect(byLine.map((task) => [task.text, task.status, task.due])).toEqual([
      ['Pack the tent', 'done', null],
      ['Book the ferry', 'todo', '2026-12-31']
    ])
  })
})
