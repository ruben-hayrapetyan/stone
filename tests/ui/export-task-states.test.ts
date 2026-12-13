/**
 * An exported note draws a cancelled task as cancelled and one under way as under way (PROGRESS.md decision 433), as
 * the editor does. The export knew only done and not done, so `- [-] Fix the gate`, given up on, printed as an open
 * box with its words plain, still to do to anyone reading.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-export-tasks-'))

beforeAll(() => {
  writeVault(vault, {
    'Chores.md': '# Chores\n\n- [ ] Pay rent\n- [/] Paint the fence\n- [-] Fix the gate\n- [x] Buy milk\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  fs.rmSync(out, { recursive: true, force: true })
})

interface Drawn {
  text: string
  struck: boolean
  /** Whether anything is drawn inside the box: a tick, a square or a dash. */
  marked: boolean
}

describe('tasks in a note exported as HTML (decision 433)', () => {
  it('draw a cancelled task struck with a dash, one under way marked, an open one plain', async () => {
    const file = path.join(out, 'Chores.html')
    ok(dir, 'dialogs', '--answer', JSON.stringify(file))
    expect(ok(dir, 'eval', "window.stone.exporter.html('Chores.md')").value).toBe(file)
    const html = fs.readFileSync(file, 'utf8')
    ok(dir, 'eval', `(() => {
      const frame = document.createElement('iframe')
      frame.id = 'export-probe'
      frame.style.cssText = 'position: fixed; left: 0; top: 0; width: 800px; height: 600px; visibility: hidden'
      frame.srcdoc = ${JSON.stringify(html)}
      document.body.append(frame)
    })()`)
    const drawn = (): Drawn[] =>
      ok(
        dir,
        'eval',
        `(() => {
          const doc = document.getElementById('export-probe')?.contentDocument
          if (!doc || doc.readyState !== 'complete') return []
          const view = doc.defaultView
          return [...doc.querySelectorAll('li.task')].map((li) => {
            const after = view.getComputedStyle(li.querySelector('.task__box'), '::after')
            return {
              text: li.textContent.trim(),
              struck: view.getComputedStyle(li).textDecorationLine.includes('line-through'),
              marked: after.content !== 'none' && after.content !== 'normal'
            }
          })
        })()`
      ).value as Drawn[]
    expect(await until(drawn, (found) => found.length === 4, 15_000)).toEqual([
      { text: 'Pay rent', struck: false, marked: false },
      { text: 'Paint the fence', struck: false, marked: true },
      { text: 'Fix the gate', struck: true, marked: true },
      { text: 'Buy milk', struck: true, marked: false }
    ])
  })
})
