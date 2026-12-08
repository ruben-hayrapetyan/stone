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
const AGAIN = 'Again.md'
const AGAIN_TEXT = '# Again\n\nSaved text.\n\nSee [[Again#Second]].\n\n## Second\n\nMore.\n'

beforeAll(() => {
  writeVault(vault, { [NOTE]: SAVED, [AGAIN]: AGAIN_TEXT })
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
const onDisk = (note = NOTE): string => fs.readFileSync(path.join(vault, note), 'utf8')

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

/**
 * Opening a note that was already open put the copy on disk back into its
 * editor, and the next save wrote that copy over what had been typed since the
 * last save: anything typed in the 0.9 s before a click on the note in the
 * file tree, quick open, a search hit or a link to one of its own headings was
 * lost (decision 128).
 */
describe('opening a note again while what was typed waits to be saved', () => {
  const typedOnce = (text: string): boolean => text.split(' Typed.').length === 2

  async function typeIntoAgain(): Promise<void> {
    ok(dir, 'call', 'openNote', JSON.stringify(AGAIN), '{"keep":true}')
    await until(() => doc().content, (text) => text.includes('Saved text.'), 10_000)
    await until(onDiskAgain, (text) => !text.includes('Typed'), 10_000)
    ok(dir, 'click', 'has=Saved text.')
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' Typed.')
  }
  const onDiskAgain = (): string => onDisk(AGAIN)

  async function putBack(): Promise<void> {
    ok(dir, 'call', 'setDoc', JSON.stringify(AGAIN), JSON.stringify(AGAIN_TEXT))
    await until(onDiskAgain, (text) => text === AGAIN_TEXT, 10_000)
  }

  it('keeps it when the note is opened again at a line in the same moment as the edit', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify(AGAIN), '{"keep":true}')
    await until(() => doc().content, (text) => text === AGAIN_TEXT, 10_000)
    const edited = AGAIN_TEXT.replace('Saved text.', 'Saved text. Typed.')
    ok(
      dir,
      'eval',
      `(async () => {
        const control = window.__stoneControl
        control.invoke('call', ['setDoc', [${JSON.stringify(AGAIN)}, ${JSON.stringify(edited)}]])
        await control.invoke('call', ['openNote', [${JSON.stringify(AGAIN)}, { keep: true, line: 7 }]])
        return true
      })()`
    )
    expect(doc().content).toBe(edited)
    await until(onDiskAgain, (text) => text === edited, 10_000)
    await putBack()
  })

  it('keeps it when the note is clicked in the file tree straight after typing', async () => {
    await typeIntoAgain()
    ok(dir, 'click', 'css=[role="treeitem"] >> text=Again')
    expect(typedOnce(doc().content)).toBe(true)
    await until(onDiskAgain, typedOnce, 10_000)
    await putBack()
  })

  it('keeps it when a link to one of its own headings is followed straight after typing', async () => {
    await typeIntoAgain()
    ok(dir, 'click', 'css=[data-wikilink]')
    await until(() => (ok(dir, 'doc') as { selection?: { line: number } }).selection?.line ?? 0, (line) => line === 7)
    expect(typedOnce(doc().content)).toBe(true)
    await until(onDiskAgain, typedOnce, 10_000)
    await putBack()
  })
})
