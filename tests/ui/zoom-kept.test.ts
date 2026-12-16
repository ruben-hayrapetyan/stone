/**
 * View › Zoom In is kept at relaunch, as VS Code keeps its window zoom and Obsidian its zoom (PROGRESS.md decision
 * 681, the fourth audit's settings-keys 21). Two Zoom Ins took the window to 120%, and it opened at 100% again; only
 * the editor's text size was kept.
 *
 * Electron keeps a zoom of its own for the page, in each window's session, and writes it when it gets to it. One it
 * had not written as Stone quit came back over Stone's own: the window opened at 120% after View › Actual Size
 * (decision 697). The scenario puts back the session's file as it was while zoomed, as a write lost at quit leaves it.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const ratio = (): number => ok(dir, 'eval', 'devicePixelRatio').value as number
let actualSize = 0

/** Electron's own files for each window's session, which hold the zoom it keeps for the page. */
const sessionFiles = (): string[] => {
  const partitions = path.join(dir, 'user-data', 'Partitions')
  return fs.readdirSync(partitions).map((name) => path.join(partitions, name, 'Preferences')).filter(fs.existsSync)
}
let whileZoomed = new Map<string, string>()
/** Whether Electron has written a zoom other than actual size for the page. */
const electronKeepsZoom = (): boolean =>
  sessionFiles().some((file) => /"per_host_zoom_levels":\{"[^"]*":\{"[^"]+":[1-9]/.test(fs.readFileSync(file, 'utf8')))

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
    await until(electronKeepsZoom, Boolean, 20_000)
    ctl(dir, 'quit')
    whileZoomed = new Map(sessionFiles().map((file) => [file, fs.readFileSync(file, 'utf8')]))
    ok(dir, 'launch', '--vault', vault, '--no-build')
    expect(await until(ratio, (now) => Math.abs(now - zoomed) < 0.01).catch(ratio)).toBeCloseTo(zoomed, 2)
  })

  it('goes back to actual size with View › Actual Size, and stays there, whatever zoom Electron kept', async () => {
    ok(dir, 'menu', 'View > Actual Size')
    await until(ratio, (now) => Math.abs(now - actualSize) < 0.01)
    ctl(dir, 'quit')
    expect(whileZoomed.size).toBeGreaterThan(0)
    for (const [file, text] of whileZoomed) fs.writeFileSync(file, text)
    ok(dir, 'launch', '--vault', vault, '--no-build')
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(ratio()).toBeCloseTo(actualSize, 2)
  })
})
