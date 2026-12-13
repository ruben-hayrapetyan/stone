/**
 * A vault's own settings cannot name library folders (PROGRESS.md decision 478). A library folder in copy mode has
 * its documents copied into the vault at each scan, so a shared vault, say a shared Dropbox folder, could name a
 * folder of this computer's in its `.stone/settings.json` and have its files copied in, from where the sync carried
 * them to the vault's owner. Library folders are paths on one computer, so they now live only in the app's settings.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const shelf = path.join(dir, 'shelf')

beforeAll(() => {
  fs.mkdirSync(shelf, { recursive: true })
  fs.writeFileSync(path.join(shelf, 'private.pdf'), '%PDF-1.4\n%%EOF\n')
  const named = { id: 'shelf', path: shelf, label: 'Shelf', mode: 'copy' }
  writeVault(vault, { 'Note.md': '# Note\n', '.stone/settings.json': JSON.stringify({ libraryFolders: [named] }) })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const copiedIn = (): string[] =>
  (fs.readdirSync(vault, { recursive: true }) as string[]).filter((name) => name.endsWith('private.pdf'))

describe('a vault whose own settings name a library folder (decision 478)', () => {
  it('copies nothing from it, and says the setting is ignored', async () => {
    ok(dir, 'eval', 'window.stone.library.scan().then((docs) => docs.length)')
    expect(copiedIn()).toEqual([])
    const said = await until(
      () => JSON.stringify(ok(dir, 'state', 'toasts')),
      (text) => text.includes('libraryFolders'),
      10_000
    )
    expect(said).toContain('ignored')
  })
})
