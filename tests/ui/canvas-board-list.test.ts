/**
 * The canvas view's list of boards follows the disk (PROGRESS.md decision 459). It was read once, when the view
 * opened, so a board a sync or another app added while it was open was not offered until the view was opened again,
 * and one deleted stayed offered, failing to open. It now follows a board added or deleted, as the file tree follows
 * notes.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  const empty = JSON.stringify({ nodes: [], edges: [] })
  writeVault(vault, { 'Home.md': '# Home\n', 'Board.canvas': empty, 'Old.canvas': empty })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'run', 'view-canvas')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const offered = (): string => {
  const names = "[...document.querySelectorAll('.canvasview select option')].map((o) => o.textContent)"
  return (ok(dir, 'eval', names).value as string[]).sort().join()
}

describe('the canvas view’s boards, while it is open (decision 459)', () => {
  it('take in a board added on disk', async () => {
    await until(offered, (boards) => boards === 'Board,Old')
    fs.writeFileSync(path.join(vault, 'Synced.canvas'), JSON.stringify({ nodes: [], edges: [] }))
    await until(offered, (boards) => boards === 'Board,Old,Synced', 8000)
  })

  it('let go of a board deleted on disk', async () => {
    await until(offered, (boards) => boards.includes('Old'))
    fs.rmSync(path.join(vault, 'Old.canvas'))
    // Not offered as a board: shown as deleted only while it is the board open (third audit, canvas-views 9).
    await until(offered, (boards) => !boards.split(',').includes('Old'), 8000)
  })
})

describe('the open board, deleted on disk (third audit, canvas-views 9)', () => {
  const picked = (): string =>
    ok(dir, 'eval', "document.querySelector('.canvasview select').selectedOptions[0]?.textContent").value as string
  const choose = (relPath: string): void => {
    ok(dir, 'eval', `(() => {
      const select = document.querySelector('.canvasview select')
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, ${JSON.stringify(relPath)})
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
  }

  it('is named as deleted, not as another board, and another board can be chosen', async () => {
    choose('Board.canvas')
    await until(picked, (shown) => shown === 'Board')
    fs.rmSync(path.join(vault, 'Board.canvas'))
    expect(await until(picked, (shown) => shown === 'Board (deleted)', 8000).catch(picked)).toBe('Board (deleted)')
    choose('Synced.canvas')
    expect(await until(picked, (shown) => shown === 'Synced', 5000).catch(picked)).toBe('Synced')
  })
})
