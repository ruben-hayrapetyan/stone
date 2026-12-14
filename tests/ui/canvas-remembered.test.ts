/**
 * The canvas view comes back to the board it left (PROGRESS.md decision 582, the third audit's canvas-views 19). On
 * `Work/Plan.canvas`, ⌘1 then ⌘3 showed `Boards/Main.canvas`, the newest board, not the one left.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const EMPTY = JSON.stringify({ nodes: [], edges: [] })

beforeAll(() => {
  writeVault(vault, { 'Work/Plan.canvas': EMPTY })
  // The newest board, which the view showed first.
  fs.mkdirSync(path.join(vault, 'Boards'), { recursive: true })
  fs.writeFileSync(path.join(vault, 'Boards', 'Main.canvas'), EMPTY)
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const shown = (): string => evalIn<string>("document.querySelector('.canvasview__head select')?.value ?? ''")
const choose = (relPath: string): void => {
  evalIn(`(() => {
    const select = document.querySelector('.canvasview__head select')
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(relPath)})
    select.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)
}

describe('the canvas view, left and come back to (third audit, canvas-views 19)', () => {
  it('shows the board it left', async () => {
    ok(dir, 'run', 'view-canvas')
    await until(shown, (value) => value !== '', 15_000)
    choose('Work/Plan.canvas')
    await until(shown, (value) => value === 'Work/Plan.canvas')
    ok(dir, 'run', 'view-notes')
    ok(dir, 'run', 'view-canvas')
    await until(shown, (value) => value !== '', 10_000)
    expect(await until(shown, (value) => value === 'Work/Plan.canvas', 3000).catch(shown)).toBe('Work/Plan.canvas')
  })

  it('shows it under its new name when it was renamed while away', async () => {
    ok(dir, 'run', 'view-notes')
    const folderShown = (): boolean =>
      evalIn("Boolean(document.querySelector('.sidebar .treerow--folder[data-path=\"Work\"]'))")
    await until(folderShown, Boolean, 10_000)
    ok(dir, 'click', 'css=.sidebar .treerow--folder[data-path="Work"] .treerow__open')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('[data-path=\"Work/Plan.canvas\"]'))"), Boolean)
    evalIn("document.querySelector('[data-kind=\"board\"][data-path=\"Work/Plan.canvas\"]').focus(); true")
    ok(dir, 'press', 'F2')
    ok(dir, 'type', 'Roadmap\n')
    await until(() => fs.existsSync(path.join(vault, 'Work', 'Roadmap.canvas')), Boolean, 10_000)
    ok(dir, 'run', 'view-canvas')
    await until(shown, (value) => value !== '', 10_000)
    const roadmap = 'Work/Roadmap.canvas'
    expect(await until(shown, (value) => value === roadmap, 3000).catch(shown)).toBe(roadmap)
  })
})
