/**
 * A regular expression's `^` and `$` in the vault search mean a line's start and end, as in the find bar and VS Code
 * (PROGRESS.md decision 272). They meant the note's: `^- \[ \]` found a note only when it began with an open task,
 * and Replace all changed only that first line, though the search reads each line on its own.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Tasks.md': '# Tasks\n\n- [ ] Ship it\nNot a task: - [ ] here\n- [ ] Write it up\n',
    'Done.md': '# Done\n\n- [x] Shipped\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const rows = (): string[] => evalIn("[...document.querySelectorAll('.hit__linerow .hit__text')].map((row) => row.textContent.trim())")

describe('a regular expression with ^ in the vault search (decision 272)', () => {
  it('lists each line that starts with an open task', async () => {
    ok(dir, 'run', 'search')
    await until(() => evalIn<boolean>("document.querySelector('.searchview input') !== null"), Boolean)
    ok(dir, 'eval', "document.querySelector('.filterbtn[data-tip=\"Regular expression\"]').click()")
    await until(() => evalIn<string>("document.querySelector('.filterbtn[data-tip=\"Regular expression\"]').getAttribute('aria-pressed')"), (on) => on === 'true')
    ok(dir, 'click', 'css=.searchview input')
    ok(dir, 'type', '^- \\[ \\]')
    expect(await until(rows, (shown) => shown.length > 0, 5000)).toEqual(['- [ ] Ship it', '- [ ] Write it up'])
  })

  it('is replaced on each of those lines by Replace all', async () => {
    const replaced = evalIn<{ replacements: number }>("window.stone.search.replaceAll('^- \\\\[ \\\\]', '- [x]', { regex: true })")
    expect(replaced.replacements).toBe(2)
    expect(fs.readFileSync(path.join(vault, 'Tasks.md'), 'utf8')).toBe('# Tasks\n\n- [x] Ship it\nNot a task: - [ ] here\n- [x] Write it up\n')
  })
})
