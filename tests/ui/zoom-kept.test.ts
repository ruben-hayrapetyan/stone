/**
 * View › Zoom In is kept at relaunch, as VS Code keeps its window zoom and Obsidian its zoom (PROGRESS.md decision
 * 681, the fourth audit's settings-keys 21). Two Zoom Ins took the window to 120%, and it opened at 100% again; only
 * the editor's text size was kept.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const ratio = (): number => ok(dir, 'eval', 'devicePixelRatio').value as number
let actualSize = 0

beforeAll(() => {
  writeVault(vault, { 'A.md': '# A\n' })
  ok(dir, 'launch', '--vault', vault)
  actualSize = ratio()
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('the window’s zoom (decision 681)', () => {
  it('is kept when Stone opens again', async () => {
    ok(dir, 'menu', 'View > Zoom In')
    ok(dir, 'menu', 'View > Zoom In')
    const zoomed = await until(ratio, (now) => now > actualSize * 1.15)
    ctl(dir, 'quit')
    ok(dir, 'launch', '--vault', vault, '--no-build')
    expect(await until(ratio, (now) => Math.abs(now - zoomed) < 0.01).catch(ratio)).toBeCloseTo(zoomed, 2)
  })

  it('goes back to actual size with View › Actual Size, and stays there', async () => {
    ok(dir, 'menu', 'View > Actual Size')
    await until(ratio, (now) => Math.abs(now - actualSize) < 0.01)
    ctl(dir, 'quit')
    ok(dir, 'launch', '--vault', vault, '--no-build')
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(ratio()).toBeCloseTo(actualSize, 2)
  })
})
