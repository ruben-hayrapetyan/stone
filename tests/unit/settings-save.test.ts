import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let folder = ''
vi.mock('electron', () => ({ app: { getPath: () => folder } }))

type SettingsModule = typeof import('../../src/main/settings')
let settings: SettingsModule

const file = (): string => path.join(folder, 'settings.json')
const onDisk = (): Record<string, unknown> => JSON.parse(fs.readFileSync(file(), 'utf8'))

beforeEach(async () => {
  folder = fs.mkdtempSync(path.join(os.tmpdir(), 'stone-settings-'))
  vi.resetModules()
  settings = await import('../../src/main/settings')
})

afterEach(() => {
  fs.rmSync(folder, { recursive: true, force: true })
})

describe('saveSettings', () => {
  it('keeps every change when saves overlap, as typing in Settings makes them', async () => {
    await Promise.all([
      settings.saveSettings({ editorFontSize: 19 }),
      settings.saveSettings({ spellcheck: false }),
      settings.saveSettings({ inboxFolder: 'Inbox' })
    ])
    expect(onDisk()).toMatchObject({ editorFontSize: 19, spellcheck: false, inboxFolder: 'Inbox' })
  })

  it('puts a change on top of a hand edit made since the last save', async () => {
    await settings.saveSettings({ spellcheck: false })
    fs.writeFileSync(file(), JSON.stringify({ ...onDisk(), editorFontSize: 21 }))
    await settings.saveSettings({ inboxFolder: 'Inbox' })
    expect(onDisk()).toMatchObject({ editorFontSize: 21, spellcheck: false, inboxFolder: 'Inbox' })
  })
})

describe('writtenByStone', () => {
  it('knows the text of its own last write, so the watcher can leave it alone', async () => {
    await settings.saveSettings({ spellcheck: false })
    expect(settings.writtenByStone(fs.readFileSync(file(), 'utf8'))).toBe(true)
    expect(settings.writtenByStone('{ "spellcheck": true }')).toBe(false)
  })

  it('knows its earlier writes too, which a watcher can read while a later one is on its way', async () => {
    await settings.saveSettings({ inboxFolder: 'Inbox t' })
    const earlier = fs.readFileSync(file(), 'utf8')
    await settings.saveSettings({ inboxFolder: 'Inbox tw' })
    await settings.saveSettings({ inboxFolder: 'Inbox two' })
    expect(settings.writtenByStone(earlier)).toBe(true)
  })

  it('takes a hand edit back to a text Stone once wrote as a hand edit, and puts the next change on it (decision 162)', async () => {
    await settings.saveSettings({ editorFontSize: 13 })
    const thirteen = fs.readFileSync(file(), 'utf8')
    fs.writeFileSync(file(), thirteen.replace('"editorFontSize": 13', '"editorFontSize": 20'))
    // What the watcher does on a text Stone did not write.
    if (!settings.writtenByStone(fs.readFileSync(file(), 'utf8'))) settings.forgetSettings()
    expect((await settings.loadSettings()).editorFontSize).toBe(20)
    fs.writeFileSync(file(), thirteen)
    expect(settings.writtenByStone(thirteen)).toBe(false)
    await settings.saveSettings({ spellcheck: true })
    expect(onDisk()).toMatchObject({ editorFontSize: 13, spellcheck: true })
  })
})
