/**
 * Go to file finds the vault's pictures and PDFs, and opens one with the system's app as its link or card does
 * (PROGRESS.md decision 669, the fourth audit's tabs-windows 16). It listed text files only, so `spec` found nothing,
 * though the field reads "Go to a note or document…" and VS Code's quick open and Obsidian's switcher list them.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
/** Each row's name, without the folder shown beside it. */
const rows = (): string[] =>
  ok(dir, 'eval', "[...document.querySelectorAll('.palette .palette__row .palette__label')].map((el) => el.textContent)")
    .value as string[]
const names = (): string[] =>
  ok(dir, 'eval', "[...document.querySelectorAll('.palette .palette__row .palette__label')].map((el) => " +
    "[...el.childNodes].filter((n) => !n.classList?.contains('palette__sub')).map((n) => n.textContent).join(''))")
    .value as string[]

beforeAll(() => {
  writeVault(vault, { 'Lecture.md': '# Lecture\n' })
  fs.mkdirSync(path.join(vault, 'Docs'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Docs', 'spec.pdf'), '%PDF-1.4\n%%EOF\n')
  fs.writeFileSync(path.join(vault, 'pic.png'), '')
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', '"Lecture.md"')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('Go to file and the vault’s pictures and PDFs (decision 669)', () => {
  it('finds a PDF in a folder and opens it with the system’s app', async () => {
    ok(dir, 'press', 'Mod+P')
    ok(dir, 'type', 'spec')
    await until(rows, (shown) => shown.length > 0).catch(rows)
    expect(names()).toEqual(['spec.pdf'])
    const result = ok(dir, 'press', 'Enter')
    expect(result.events.toasts).toEqual([])
    expect(result.events.external).toEqual([
      { kind: 'openPath', target: expect.stringMatching(/[\\/]Docs[\\/]spec\.pdf$/) }
    ])
  })

  it('opens the picture at the vault’s root it lists, not the attachments folder’s of the same name', async () => {
    fs.mkdirSync(path.join(vault, 'attachments'), { recursive: true })
    fs.writeFileSync(path.join(vault, 'attachments', 'pic.png'), '')
    ok(dir, 'press', 'Mod+P')
    ok(dir, 'type', 'pic')
    const listed = await until(rows, (shown) => shown.length === 2).catch(rows)
    expect(listed.toSorted()).toEqual(['pic.pngVault root', 'pic.pngattachments'])
    if (listed[0] !== 'pic.pngVault root') ok(dir, 'press', 'ArrowDown')
    const result = ok(dir, 'press', 'Enter')
    expect(result.events.external).toEqual([{ kind: 'openPath', target: path.join(vault, 'pic.png') }])
  })
})
