/**
 * A file opened by a command gets the keys, as a note does (PROGRESS.md decision 636, the fourth audit's
 * settings-keys 13). "Open the settings file" and "Open this vault's settings file" opened the file in a tab and left
 * the keys on the page, so typing did nothing until the file was clicked; a PDF opened from Go to file was left the
 * same way, its arrows and Page Down scrolling nothing. Decision 161 gave code and text files from Go to file the keys.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'
import { pdfOf } from './pdf-file'

const { dir, vault } = newSession()
const papers = path.join(dir, 'Papers')

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n\nText.\n' })
  fs.mkdirSync(papers, { recursive: true })
  fs.writeFileSync(path.join(papers, 'manual.pdf'), pdfOf(2))
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
/** The tab whose part has the keys, by its target, or '' with the keys elsewhere. */
const keysIn = (): string =>
  evalIn(`document.activeElement?.closest('[data-doc-key]')?.dataset.docKey ?? ''`)

async function fromTheNote(): Promise<void> {
  ok(dir, 'run', 'view-notes')
  ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
  await until(() => ok(dir, 'state').activeRelPath, (open) => open === 'Home.md')
  ok(dir, 'click', 'css=.panes__pane[data-active="true"] .cm-content')
  await until(keysIn, (key) => key === 'Home.md')
}

describe('a file opened by a command (decision 636)', () => {
  it('has the keys when it is the app’s settings file, chosen in the palette', async () => {
    await fromTheNote()
    ok(dir, 'press', 'Mod+K')
    ok(dir, 'type', 'Open the settings file')
    ok(dir, 'press', 'Enter')
    await until(keysIn, (key) => key.endsWith('user-data/settings.json'), 5000)
  })

  it('has them when it is the vault’s settings file', async () => {
    await fromTheNote()
    ok(dir, 'run', 'open-vault-settings-file')
    const vaultFile = (key: string): boolean => key.endsWith('settings.json') && !key.includes('user-data')
    await until(keysIn, vaultFile, 5000)
  })

  it('has them when it is a PDF from Go to file', async () => {
    ok(dir, 'dialogs', '--answer', JSON.stringify(papers))
    ok(dir, 'run', 'library-add-folder')
    const indexed = (): boolean => evalIn(`window.__stoneControl.invoke('state', [['documents']])
      .then((reply) => reply.value.documents.some((d) => d.name.startsWith('manual')))`)
    await until(indexed, Boolean, 15_000)
    await fromTheNote()
    ok(dir, 'press', 'Mod+P')
    ok(dir, 'type', 'manual')
    ok(dir, 'press', 'Enter')
    await until(keysIn, (key) => key.endsWith('manual.pdf'), 8000)
  })
})
