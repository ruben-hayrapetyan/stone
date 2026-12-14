/**
 * An import says how many notes it could not read, and counts the problems it does not name (PROGRESS.md decision
 * 570, the third audit's import 20). From a folder holding five notes and two scans Stone could not read, it showed a
 * toast for each of its first three problems and said nothing of the rest, nor how many notes it skipped.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const source = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-import-problems-'))
const locked = ['scan 1.pdf', 'scan 2.pdf', ...[1, 2, 3, 4, 5].map((n) => `Locked ${n}.md`)]

beforeAll(() => {
  writeVault(source, Object.fromEntries([['Readable.md', '# Readable\n'], ...locked.map((name) => [name, 'x'])]))
  for (const name of locked) fs.chmodSync(path.join(source, name), 0o000)
  writeVault(vault, { 'Home.md': '# Home\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  for (const name of locked) fs.chmodSync(path.join(source, name), 0o644)
  fs.rmSync(source, { recursive: true, force: true })
})

const toasts = (): string[] =>
  ok(dir, 'eval', "[...document.querySelectorAll('.toast')].map((toast) => toast.innerText)").value as string[]

describe('the end of an import with problems (third audit, import 20)', () => {
  it('says in one message how many notes it could not read, names three problems and counts the rest', async () => {
    ok(dir, 'press', 'Mod+,')
    ok(
      dir,
      'eval',
      `(() => {
        const row = [...document.querySelectorAll('.modal--settings .row')]
          .find((row) => row.querySelector('b')?.textContent === 'Import notes')
        const button = [...row.querySelectorAll('button')].find((button) => button.textContent === 'Markdown')
        button.dataset.scenario = 'import-markdown'
        button.scrollIntoView()
      })()`
    )
    ok(dir, 'dialogs', '--answer', JSON.stringify(source))
    ok(dir, 'click', 'css=[data-scenario="import-markdown"]')
    const shown = await until(toasts, (found) => found.some((text) => text.includes('imported')), 15_000).catch(toasts)
    const message = shown.filter((text) => text.includes('imported'))
    expect(message).toHaveLength(1)
    expect(message[0]).toContain('1 note imported into Imported/Markdown. 5 notes could not be read.')
    expect(message[0]).toContain('And 4 more problems.')
    expect(shown.filter((text) => text.startsWith('Could not'))).toEqual([])
  })
})
