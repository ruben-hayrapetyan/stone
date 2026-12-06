/**
 * Edits to the app's settings.json stick (friction log, app 8; PROGRESS.md
 * decision 113). Main read the file once and kept it: a hand edit, or one made
 * in Stone's own "Open the settings file", was ignored while Stone ran, and
 * the next change made in Settings wrote the old copy back over it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()
let file = ''

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
  file = path.join((ok(dir, 'status') as { userData: string }).userData, 'settings.json')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const onDisk = (): Record<string, unknown> => JSON.parse(fs.readFileSync(file, 'utf8'))
const editByHand = (patch: Record<string, unknown>): void => fs.writeFileSync(file, JSON.stringify({ ...onDisk(), ...patch }, null, 2))
const inStone = (): Record<string, unknown> => ok(dir, 'state', 'settings').settings as Record<string, unknown>

describe("the app's settings file", () => {
  it('keeps a hand edit when a setting is changed in Stone straight after', () => {
    editByHand({ editorFontSize: 19 })
    ok(dir, 'call', 'updateSettings', '{"spellcheck":false}')
    expect(onDisk()).toMatchObject({ editorFontSize: 19, spellcheck: false })
  })

  it('takes up a hand edit while Stone runs', async () => {
    editByHand({ editorFontSize: 21 })
    await until(() => inStone().editorFontSize, (size) => size === 21, 8000)
  })
})
