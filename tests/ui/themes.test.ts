/**
 * Choosing a theme by looking at it (PROGRESS.md decision 105) and the
 * high-contrast themes (decision 106): the picker shows each theme as the
 * selection reaches it and puts the old one back on Escape, Settings previews
 * on hover, and the high-contrast focus ring is the theme's own colour.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Top.md': 'Top\n', 'Themes/zinc.css': ':root { --zinc-loaded: yes; }\n' })
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ theme: 'dark' }))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const painted = (): string => evalIn(`document.documentElement.dataset.theme ?? ''`)
const saved = (): string => (ok(dir, 'state', 'settings').settings as { theme: string }).theme
const zincShown = (): boolean => evalIn(`getComputedStyle(document.documentElement).getPropertyValue('--zinc-loaded').trim() === 'yes'`)
const pickerOpen = (): boolean => evalIn(`document.querySelector('.theme-picker') !== null`)
const rows = (): string[] => evalIn(`[...document.querySelectorAll('.theme-picker .palette__row')].map((r) => r.querySelector('.palette__label').innerText.trim() + (r.dataset.active === 'true' ? '*' : ''))`)

async function openPicker(): Promise<void> {
  ok(dir, 'run', 'choose-theme')
  await until(pickerOpen, (open) => open)
}

describe('the theme picker', () => {
  it('lists every theme, built in and the vault’s, starting on the one in force', async () => {
    await openPicker()
    expect(rows()).toEqual(['System', 'Limestone', 'Basalt*', 'Tango', 'High contrast dark', 'High contrast light', 'zinc'])
  })

  it('leaves the window it previews undimmed, as VS Code’s does (decision 166)', () => {
    const scrim = evalIn<string>("getComputedStyle(document.querySelector('.theme-picker').parentElement).backgroundColor")
    expect(scrim).toBe('rgba(0, 0, 0, 0)')
  })

  it('shows each theme as the selection reaches it, and puts back the one in force on Escape', async () => {
    ok(dir, 'press', 'ArrowDown')
    await until(painted, (theme) => theme === 'tango')
    ok(dir, 'press', 'ArrowDown')
    await until(painted, (theme) => theme === 'contrast-dark')
    ok(dir, 'press', 'Escape')
    await until(pickerOpen, (open) => !open)
    expect(painted()).toBe('dark')
    expect(saved()).toBe('dark')
  })

  it('shows a vault theme over the built-in one, found by typing part of its name', async () => {
    await openPicker()
    ok(dir, 'type', 'zin')
    await until(rows, (list) => list.join() === 'zinc*')
    await until(zincShown, (shown) => shown)
    ok(dir, 'press', 'Escape')
    await until(zincShown, (shown) => !shown)
  })

  it('keeps the theme chosen with Enter, and it is still there after a relaunch', async () => {
    await openPicker()
    ok(dir, 'press', 'ArrowDown', '--repeat', '3')
    await until(painted, (theme) => theme === 'contrast-light')
    ok(dir, 'press', 'Enter')
    await until(pickerOpen, (open) => !open)
    await until(saved, (theme) => theme === 'contrast-light')
    ok(dir, 'quit')
    ok(dir, 'launch', '--vault', vault)
    await until(painted, (theme) => theme === 'contrast-light')
  }, 120_000)
})

describe('choosing a theme in Settings', () => {
  const themeButton = (label: string): string => `css=.settings-themes >> text=${label}`

  it('previews a theme while the pointer rests on it, and puts the chosen one back when it leaves', async () => {
    ok(dir, 'run', 'settings')
    await until(() => evalIn<boolean>(`document.querySelector('.settings-themes') !== null`), (shown) => shown)
    ok(dir, 'hover', themeButton('Tango'))
    await until(painted, (theme) => theme === 'tango')
    ok(dir, 'hover', 'css=.settings-themes', '--at', 'top')
    ok(dir, 'hover', '20,20')
    await until(painted, (theme) => theme === 'contrast-light')
  })

  it('keeps the theme clicked', async () => {
    ok(dir, 'click', themeButton('High contrast dark'))
    await until(saved, (theme) => theme === 'contrast-dark')
    ok(dir, 'hover', '20,20')
    expect(painted()).toBe('contrast-dark')
    ok(dir, 'press', 'Escape')
  })
})

describe('the high-contrast themes', () => {
  it('ring what has the keyboard in the theme’s focus colour', async () => {
    await until(() => evalIn<boolean>(`document.querySelector('.settings') === null`), (closed) => closed)
    ok(dir, 'press', 'Tab')
    const ring = (): string => evalIn(`(() => { const s = getComputedStyle(document.activeElement); return s.outlineStyle + ' ' + s.outlineColor })()`)
    await until(ring, (value) => value === 'solid rgb(252, 233, 79)')
  })
})
