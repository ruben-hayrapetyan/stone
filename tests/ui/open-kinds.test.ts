/**
 * A card opens only the kinds of file Stone shows: pictures, films, sounds and PDFs (PROGRESS.md decision 369,
 * answering the open question). A canvas card for a file and an embed's card handed any file of the vault to the
 * system's app, so a note or a canvas synced in from elsewhere could launch a script with a click.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const card = (id: string, file: string, x: number): object => ({
  id, type: 'file', file, x, y: 0, width: 200, height: 150
})
const cards = [card('script', 'Tools/run.sh', 0), card('pdf', 'Docs/paper.pdf', 250)]

beforeAll(() => {
  writeVault(vault, {
    'Board.canvas': JSON.stringify({ nodes: cards, edges: [] }),
    'Embeds.md': '# Embeds\n\n![[Tools/run.sh]]\n'
  })
  fs.mkdirSync(path.join(vault, 'Tools'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Tools/run.sh'), '#!/bin/sh\necho hello\n', { mode: 0o755 })
  fs.mkdirSync(path.join(vault, 'Docs'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Docs/paper.pdf'), '%PDF-1.4\n%%EOF\n')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const REFUSED = 'Stone opens pictures, films, sounds and PDFs, and not "run.sh".'

describe('a card for a file (decision 369)', () => {
  it('on a canvas, opens a PDF and not a script, and says why', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => evalIn<number>("document.querySelectorAll('.cnode').length"), (count) => count === 2, 15_000)
    const script = ok(dir, 'click', 'css=[data-node-id="script"]', '--double')
    expect(script.events.external).toEqual([])
    expect(script.events.toasts.map((toast: { message: string }) => toast.message)).toContain(REFUSED)
    const pdf = ok(dir, 'click', 'css=[data-node-id="pdf"]', '--double')
    const opened = { kind: 'openPath', target: expect.stringMatching(/[\\/]Docs[\\/]paper\.pdf$/) }
    expect(pdf.events.external).toEqual([opened])
  })

  it('in a note, does not open a script, and says why', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Embeds.md'))
    await until(() => evalIn<number>("document.querySelectorAll('.cm-embed__file').length"), (count) => count === 1)
    const script = ok(dir, 'click', 'css=.cm-embed__file')
    expect(script.events.external).toEqual([])
    const shown = await until(
      () => evalIn<string>("[...document.querySelectorAll('.toast')].map((toast) => toast.innerText).join('\\n')"),
      (text) => text.includes(REFUSED)
    )
    expect(shown).toContain(REFUSED)
  })
})
