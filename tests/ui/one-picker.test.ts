/**
 * One picker at a time (PROGRESS.md decision 150), as VS Code shows one quick pick. A second picker opened over
 * the first used to leave both on screen, their focus traps pulling focus back and forth until the stack
 * overflowed, and the keyboard reached neither.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Alpha.md': '# Alpha\n\nSome text.\n', 'Beta.md': '# Beta\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const shown = (): string[] => evalIn("[...document.querySelectorAll('[role=dialog][aria-modal=true]')].map((d) => d.getAttribute('aria-label'))")
const focusIn = (label: string): boolean => evalIn(`Boolean(document.activeElement?.closest('[role=dialog][aria-label="${label}"]'))`)
const inEditor = (): boolean => evalIn("Boolean(document.activeElement?.closest('.cm-editor'))")
const theme = (): string => evalIn('document.documentElement.dataset.theme')

/** Press a key and return the errors it caused. */
function press(chord: string): string[] {
  return (ok(dir, 'press', chord).events?.errors ?? []) as string[]
}

async function inNote(): Promise<void> {
  ok(dir, 'call', 'openNote', '"Alpha.md"', '{"keep":true}')
  ok(dir, 'click', 'css=.note[data-focused="true"] .cm-content >> has=Some text.')
  await until(inEditor, (inside) => inside)
}

describe('a picker opened over another', () => {
  it('replaces the palette with quick open, focus and all, without an error', async () => {
    await inNote()
    expect(press('Mod+Shift+P')).toEqual([])
    await until(shown, (open) => open.join() === 'Command palette')
    expect(press('Mod+P')).toEqual([])
    await until(shown, (open) => open.join() === 'Go to file')
    await until(() => focusIn('Go to file'), (inside) => inside)
    ok(dir, 'type', 'Beta')
    await until(() => evalIn<string>("document.querySelector('[aria-label=\"Go to file\"] input')?.value ?? ''"), (text) => text === 'Beta')
  })

  it('gives the note its caret back on Escape, with nothing left open', async () => {
    ok(dir, 'press', 'Escape')
    await until(shown, (open) => open.length === 0)
    await until(inEditor, (inside) => inside)
  })

  it('replaces quick open with the palette', async () => {
    expect(press('Mod+P')).toEqual([])
    await until(shown, (open) => open.join() === 'Go to file')
    expect(press('Mod+Shift+P')).toEqual([])
    await until(shown, (open) => open.join() === 'Command palette')
    await until(() => focusIn('Command palette'), (inside) => inside)
    ok(dir, 'press', 'Escape')
    await until(shown, (open) => open.length === 0)
    await until(inEditor, (inside) => inside)
  })

  it('puts the theme back when quick open replaces the theme picker mid-preview', async () => {
    // From Basalt, whose next theme always looks different. From System, the next is Limestone, which a light
    // system already shows, so on Linux the preview changed nothing (found at the gate of decisions 149 to 153).
    ok(dir, 'call', 'updateSettings', '{"theme":"dark"}')
    await until(theme, (painted) => painted === 'dark')
    const before = theme()
    ok(dir, 'run', 'choose-theme')
    await until(shown, (open) => open.join() === 'Choose a theme')
    await until(() => focusIn('Choose a theme'), (inside) => inside)
    ok(dir, 'press', 'ArrowDown')
    await until(theme, (painted) => painted !== before)
    expect(press('Mod+P')).toEqual([])
    await until(shown, (open) => open.join() === 'Go to file')
    await until(theme, (painted) => painted === before)
    ok(dir, 'press', 'Escape')
    await until(shown, (open) => open.length === 0)
    ok(dir, 'call', 'updateSettings', '{"theme":"system"}')
  })
})
