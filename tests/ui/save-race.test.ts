/**
 * Typing while a save is being written (decision 110). The save finished and
 * marked the note clean although newer text had arrived; the file watcher
 * then saw Stone's own write, found a "clean" note whose disk copy differed,
 * and put the disk copy back into the editor. What was typed in between was
 * gone. Found through "inserts math with Mod+Shift+E", which failed when its
 * keystroke landed during the save of the step before.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTE = 'Race.md'
const SAVED = 'Saved line.\n'
const TYPED = 'Saved line.\nTyped while it was saving.\n'

beforeAll(() => {
  writeVault(vault, { [NOTE]: SAVED })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  content: string
  dirty: boolean
}
const doc = (): Doc => ok(dir, 'doc') as Doc
const onDisk = (): string => fs.readFileSync(path.join(vault, NOTE), 'utf8')

describe('typing while the note is being saved', () => {
  it('keeps what was typed, in the editor and then on disk', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify(NOTE), '{"keep":true}')
    await until(() => doc().content, (text) => text === SAVED, 10_000)
    // Starts a save and edits in the same tick, so the edit always lands while the save is on its way.
    ok(
      dir,
      'eval',
      `(async () => {
        const control = window.__stoneControl
        const saving = control.invoke('call', ['saveDoc', [${JSON.stringify(NOTE)}]])
        control.invoke('call', ['setDoc', [${JSON.stringify(NOTE)}, ${JSON.stringify(TYPED)}]])
        await saving
        return true
      })()`
    )
    expect(doc()).toMatchObject({ content: TYPED, dirty: true })
    await until(onDisk, (text) => text === TYPED, 10_000)
    expect(doc().content).toBe(TYPED)
  })
})
