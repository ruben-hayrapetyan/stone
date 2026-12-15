/**
 * Every way of bringing a tab or a split to front puts the keys in its editor (PROGRESS.md decision 620, the fourth
 * audit's tabs-windows 4 and 5). Next and Previous tab, ⌘W, ⌘⇧T, a click on a tab and a tab dragged to another
 * split left the keys on the page or the tab's label, and Split the editor left them in the old split, so what was
 * typed next went nowhere or into the note behind. Ctrl+Tab and Ctrl+1…9 already put them in the note.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const NOTES = [1, 2, 3, 4].map((n) => `Keys/Note ${n}.md`)

beforeAll(() => {
  const body = (i: number): string => `# Note ${i + 1}\n\nBody of note ${i + 1}.\n`
  writeVault(vault, Object.fromEntries(NOTES.map((relPath, i) => [relPath, body(i)])))
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const state = () => ok(dir, 'state')
/** The split and note the keys are in, as "1 Keys/Note 2.md", or "none" and the element they are on. */
const keys = (): string =>
  evalIn(`(() => {
    const el = document.activeElement
    const doc = el?.closest('[data-doc-key]')
    const pane = el?.closest('[data-pane-index]')
    const inEditor = el?.classList.contains('cm-content') && doc && pane
    return inEditor ? pane.dataset.paneIndex + ' ' + doc.dataset.docKey : 'none ' + el?.tagName
  })()`)
const keysIn = (pane: number, relPath: string) => until(keys, (now) => now === `${pane} ${relPath}`, 5000)
const frontKeys = () => `${state().activePane} ${state().activeRelPath}`

describe('the keys after a tab or a split comes to front (decision 620)', () => {
  it('are in the note Next and Previous tab show, and what is typed lands there', async () => {
    for (const relPath of NOTES) ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"newTab":true}')
    await until(() => state().activeRelPath, (open) => open === NOTES[3])
    ok(dir, 'click', 'css=.panes__pane[data-active="true"] .cm-content')
    ok(dir, 'press', 'Mod+Alt+ArrowLeft')
    await keysIn(0, NOTES[2])
    ok(dir, 'type', 'zz')
    await until(() => fs.readFileSync(path.join(vault, NOTES[2]), 'utf8'), (text) => text.includes('zz'), 10_000)
    ok(dir, 'press', 'Mod+Alt+ArrowRight')
    await keysIn(0, NOTES[3])
  })

  it('are in the note in front after ⌘W, and in the tab ⌘⇧T reopens', async () => {
    ok(dir, 'press', 'Mod+W')
    await until(keys, (now) => now === frontKeys() && !now.endsWith(NOTES[3]), 5000)
    ok(dir, 'press', 'Mod+Shift+T')
    await keysIn(0, NOTES[3])
  })

  it('are in the note whose tab is clicked', async () => {
    ok(dir, 'click', `css=[role=tab][data-tip="${NOTES[0]}"] .tab__label`)
    await keysIn(0, NOTES[0])
  })

  it('are in the new split after Split the editor, from the palette or the split button', async () => {
    ok(dir, 'press', 'Mod+K')
    ok(dir, 'type', 'split the editor')
    ok(dir, 'press', 'Enter')
    await until(() => state().panes.length, (count) => count === 2)
    await keysIn(1, NOTES[0])
    ok(dir, 'click', 'css=.panes__pane[data-pane-index="0"] [aria-label="Split the editor"]')
    await until(() => state().panes.length, (count) => count === 3)
    await until(keys, (now) => now === frontKeys() && !now.startsWith('0 '), 5000)
  })

  it('are in the tab dragged to another split', async () => {
    const tab = `css=.panes__pane[data-pane-index="0"] [role=tab][data-tip="${NOTES[1]}"]`
    ok(dir, 'drag', tab, 'css=.panes__pane[data-pane-index="1"] .tabstrip__tabs')
    await until(() => state().activeRelPath, (open) => open === NOTES[1])
    await keysIn(state().activePane, NOTES[1])
    expect(state().activePane).not.toBe(0)
  })
})
