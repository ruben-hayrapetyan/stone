/**
 * A canvas card finds its note as a link does, in any case and with or without its `.md` (PROGRESS.md decision 454).
 * A card named its note by its exact path alone, so one written `trips/keep`, for the note `Trips/Keep.md`, said
 * "This note is no longer in the vault." and a double-click opened nothing of it.
 */
import { afterAll, beforeAll, describe, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const card = { id: 'card', type: 'file', file: 'trips/keep', x: 0, y: 0, width: 280, height: 160 }
  writeVault(vault, {
    'Home.md': '# Home\n',
    'Trips/Keep.md': '# Keep\n\nThe kept note.\n',
    'Board.canvas': JSON.stringify({ nodes: [card], edges: [] })
  })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'run', 'view-canvas')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const shown = (): string => ok(dir, 'eval', "document.querySelector('.canvasview')?.innerText ?? ''").value as string

describe('a canvas card naming its note in another case, without its .md (decision 454)', () => {
  it('shows the note', async () => {
    await until(shown, (text) => text.includes('The kept note.'))
  })

  it('opens the note on a double-click', async () => {
    ok(dir, 'click', 'css=[data-node-id="card"]', '--double')
    const active = (): string => ok(dir, 'state', 'activeRelPath').activeRelPath as string
    await until(active, (relPath) => relPath === 'Trips/Keep.md')
  })
})
