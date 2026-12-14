/**
 * A folder of boards, pictures or PDFs says what it holds when it is trashed and in the trash (third audit,
 * canvas-views 11). Only notes were counted: `Boards/` holding `Main.canvas` was "0 notes inside." in the dialog,
 * "folder · 0 notes" in the trash under a heading of "1 note", and its preview listed nothing, so it could be emptied
 * for good by someone who believed it empty.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Boards/Main.canvas': '{"nodes":[],"edges":[]}', 'Boards/scan.pdf': '%PDF-1.4\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a folder holding a board and a PDF (third audit, canvas-views 11)', () => {
  it('says so in the dialog that trashes it', () => {
    ok(dir, 'dialogs', '--answer', '0')
    ok(dir, 'click', 'css=.sidebar__list >> text=Boards', '--right')
    const result = ok(dir, 'click', 'text=Move folder to trash')
    expect(result.events.dialogs[0].detail).toMatch(/^2 files inside\./)
  })

  it('says so in the trash, and its preview lists them', async () => {
    ok(dir, 'run', 'view-trash')
    const list = (): string => ok(dir, 'text', 'css=.tasks').text as string
    await until(list, (text) => text.includes('Boards'))
    expect(list()).toMatch(/1 item\b/)
    expect(list()).toMatch(/folder · 2 files/)
    ok(dir, 'click', 'css=.trashrow >> text=Boards')
    const preview = "[...document.querySelectorAll('.trash__notes li')].map((li) => li.textContent)"
    expect(await until(() => evalIn<string[]>(preview), (files) => files.length > 0, 5000)).toEqual([
      'Main.canvas',
      'scan.pdf'
    ])
  })
})
