/**
 * An Evernote checklist comes in as tasks (PROGRESS.md decision 357). Evernote 10 writes a checklist as a list styled
 * `--en-todo`, each item `--en-checked`; it came in as plain bullets, and which items were done was lost.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const from = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-evernote-checklists-'))
const enex = path.join(from, 'Trip.enex')

beforeAll(() => {
  const done = '<li style="--en-checked:true;"><div>Pack the tent</div></li>'
  const open = '<li style="--en-checked:false;"><div>Book the ferry</div></li>'
  const content = `<en-note><ul style="--en-todo:true;">${done}${open}</ul></en-note>`
  const note = `<note><title>Trip</title><content><![CDATA[${content}]]></content></note>`
  fs.writeFileSync(enex, `<?xml version="1.0"?>\n<en-export>${note}</en-export>\n`)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(from, { recursive: true, force: true })
})

describe('an Evernote checklist (decision 357)', () => {
  it('comes in as tasks, the done one done and the open one open', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(enex))
    ok(dir, 'eval', "window.stone.importer.run('evernote', 'Imported')")
    const note = fs.readFileSync(path.join(vault, 'Imported', 'Trip.md'), 'utf8')
    expect(note).toContain('- [x] Pack the tent\n\n- [ ] Book the ferry')
    type Task = { line: number; text: string; status: string }
    const tasks = (): Task[] => ok(dir, 'eval', 'window.stone.tasks.all()').value as Task[]
    const found = await until(tasks, (all) => all.length === 2, 15_000)
    const byLine = [...found].sort((a, b) => a.line - b.line)
    expect(byLine.map((task) => [task.text, task.status])).toEqual([
      ['Pack the tent', 'done'],
      ['Book the ferry', 'todo']
    ])
  })
})
