/**
 * A vault of folders with no notes in them yet shows its folders (friction
 * log, files 22; PROGRESS.md decision 116). The tree was drawn only when there
 * was a note, so a vault set up with empty folders said "No pages yet".
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until } from './ctl'

const { dir } = newSession()
const blank = path.join(dir, 'folders-only')

beforeAll(() => {
  for (const folder of ['Projects', 'Journal', 'Projects/Later']) fs.mkdirSync(path.join(blank, folder), { recursive: true })
  ok(dir, 'launch', '--vault', blank)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const folderRows = (): string[] => evalIn("[...document.querySelectorAll('[role=tree] .treerow--folder')].map((row) => row.textContent.trim())")

describe('a vault with folders and no notes', () => {
  it('shows its folders in the tree', async () => {
    await until(folderRows, (rows) => rows.some((row) => row.startsWith('Journal')) && rows.some((row) => row.startsWith('Projects')))
    expect(evalIn<string>("document.querySelector('[role=tree]').innerText")).not.toContain('No notes yet')
  })
})
