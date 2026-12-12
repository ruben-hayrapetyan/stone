/**
 * A canvas card for a picture shows it, and a card for another file names it and opens it (PROGRESS.md decision
 * 316). Both said "This note is no longer in the vault.", and double-clicking one said so again in a toast.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

beforeAll(() => {
  writeVault(vault, { 'Board.canvas': "{\"nodes\": [{\"id\": \"pic\", \"type\": \"file\", \"file\": \"Attachments/pic.png\", \"x\": 0, \"y\": 0, \"width\": 200, \"height\": 150}, {\"id\": \"pdf\", \"type\": \"file\", \"file\": \"Docs/paper.pdf\", \"x\": 250, \"y\": 0, \"width\": 200, \"height\": 150}], \"edges\": []}" })
  fs.mkdirSync(path.join(vault, 'Attachments'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Attachments/pic.png'), PNG)
  fs.mkdirSync(path.join(vault, 'Docs'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Docs/paper.pdf'), '%PDF-1.4\n%%EOF\n')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('a canvas card for a picture or a PDF (decision 316)', () => {
  it('shows the picture, and names the PDF, with neither said to be missing', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => evalIn<number>("document.querySelectorAll('.cnode').length"), (count) => count === 2, 15_000)
    const loaded = (): boolean => evalIn<boolean>(`document.querySelector('[data-node-id="pic"] img')?.naturalWidth === 1`)
    await until(loaded, Boolean)
    expect(evalIn<string>(`document.querySelector('[data-node-id="pdf"]').innerText`)).toContain('paper.pdf')
    expect(evalIn<string>("document.querySelector('.canvasview').innerText")).not.toContain('no longer')
  })

  it('opens the PDF with the system’s app on a double-click', () => {
    const result = ok(dir, 'click', 'css=[data-node-id="pdf"]', '--double')
    expect(result.events.toasts).toEqual([])
    expect(result.events.external).toEqual([{ kind: 'openPath', target: expect.stringMatching(/[\\/]Docs[\\/]paper\.pdf$/) }])
  })
})
