/**
 * A card for a missing PDF or board says it is gone (PROGRESS.md decision 585, the third audit's canvas-views 22).
 * `Docs/spec.pdf` and `Gone.canvas`, neither in the vault, showed their names as a card for a file there does.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const card = (id: string, file: string, x: number) => ({ id, type: 'file', file, x, y: 0, width: 220, height: 120 })

beforeAll(() => {
  writeVault(vault, {
    'Board.canvas': JSON.stringify({
      nodes: [card('pdf', 'Docs/spec.pdf', 0), card('board', 'Gone.canvas', 260), card('here', 'Docs/here.pdf', 520)],
      edges: []
    })
  })
  fs.mkdirSync(path.join(vault, 'Docs'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Docs', 'here.pdf'), '%PDF-1.4\n')
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const cardText = (id: string): string =>
  ok(dir, 'eval', `document.querySelector('[data-node-id="${id}"]')?.innerText ?? ''`).value as string
const GONE = 'This file is no longer in the vault.'
/** The card's text once it says its file is gone, or once it no longer does. */
const cardOnce = (id: string, gone: boolean): Promise<string> =>
  until(() => cardText(id), (text) => text.includes('no longer') === gone, 8000).catch(() => cardText(id))

describe('cards for files not in the vault (third audit, canvas-views 22)', () => {
  it('say the file or board is gone, and a card for a file there does not', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(() => cardText('here'), (text) => text.includes('here.pdf'), 15_000)
    expect(await cardOnce('pdf', true)).toBe(`spec.pdf\n${GONE}`)
    expect(cardText('board')).toBe('Gone.canvas\nThis board is no longer in the vault.')
    expect(cardText('here')).toBe('here.pdf')
  })

  it('says so once a file on it is deleted, and stops once it is back', async () => {
    fs.rmSync(path.join(vault, 'Docs', 'here.pdf'))
    expect(await cardOnce('here', true)).toBe(`here.pdf\n${GONE}`)
    fs.writeFileSync(path.join(vault, 'Docs', 'here.pdf'), '%PDF-1.4\n')
    expect(await cardOnce('here', false)).toBe('here.pdf')
  })
})
