/**
 * Keys an input method uses while it composes text are left to it (PROGRESS.md decision 288). Japanese, Chinese and
 * Korean are typed through one: Enter picks a candidate and Escape drops it, and Chromium hands both to the page,
 * marked as composing. Quick open opened its row on that Enter, the tree's name box made the note under the
 * half-typed name, and Escape closed the box, the palette, the find bar, Settings or zen mode. The keys are sent here
 * as an input method sends them, since none runs on the test machine.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Alpha.md': '# Alpha\n\nText.\n', 'Beta.md': '# Beta\n\nMore.\n', 'Plants/Roses.md': '# Roses\n' })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Alpha.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const shown = (selector: string): boolean => evalIn(`document.querySelector(${JSON.stringify(selector)}) !== null`)
const active = (): string | null => ok(dir, 'state', 'activeRelPath').activeRelPath as string | null
/** Long enough for anything the keys set off to have shown on screen. */
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 500))

/** Keys as an input method hands them over while it composes. */
async function composing(selector: string, ...keys: string[]): Promise<void> {
  for (const key of keys) {
    ok(dir, 'eval', `(() => {
      // A key that closed the field leaves the next one nowhere to go, and the test says what is on screen.
      const target = document.querySelector(${JSON.stringify(selector)})
      target?.dispatchEvent(new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, isComposing: true, bubbles: true, cancelable: true }))
      return true
    })()`)
  }
  await settle()
}

describe('keys an input method is composing with (decision 288)', () => {
  it('leave quick open open, on its row, with nothing opened', async () => {
    ok(dir, 'press', 'Mod+P')
    await until(() => shown('.palette__input'), Boolean)
    ok(dir, 'type', 'beta')
    await until(() => evalIn<number>("document.querySelectorAll('.palette__row').length"), (rows) => rows > 0)
    await composing('.palette__input', 'ArrowDown', 'Enter', 'Escape')
    expect({ open: shown('.palette__input'), active: active() }).toEqual({ open: true, active: 'Alpha.md' })
    ok(dir, 'press', 'Escape')
    await until(() => shown('.palette__input'), (open) => !open)
  })

  it('leave the command palette open, with nothing run', async () => {
    ok(dir, 'run', 'palette')
    await until(() => shown('.palette__input'), Boolean)
    await composing('.palette__input', 'Enter', 'Escape')
    expect({ open: shown('.palette__input'), active: active() }).toEqual({ open: true, active: 'Alpha.md' })
    ok(dir, 'press', 'Escape')
    await until(() => shown('.palette__input'), (open) => !open)
  })

  it('leave a prompt open', async () => {
    ok(dir, 'run', 'new-note')
    await until(() => shown('.modal--prompt input'), Boolean)
    await composing('.modal--prompt input', 'Escape')
    expect(shown('.modal--prompt')).toBe(true)
    ok(dir, 'press', 'Escape')
    await until(() => shown('.modal--prompt'), (open) => !open)
  })

  it('leave the tree’s name box naming, with no note made', async () => {
    await until(
      () => {
        ok(dir, 'hover', 'css=.treerow--folder >> text=Plants')
        return evalIn<boolean>(`Boolean(document.querySelector('[aria-label="New note in Plants"]')?.checkVisibility())`)
      },
      (visible) => visible
    )
    ok(dir, 'click', 'label=New note in Plants')
    await until(() => shown('.treerow--naming input'), Boolean)
    ok(dir, 'type', 'Lilies')
    await composing('.treerow--naming input', 'Enter', 'Escape')
    expect({ naming: shown('.treerow--naming input'), made: fs.existsSync(path.join(vault, 'Plants/Lilies.md')) }).toEqual({ naming: true, made: false })
    ok(dir, 'press', 'Enter')
    await until(() => fs.existsSync(path.join(vault, 'Plants/Lilies.md')), Boolean)
  })

  it('leave the find bar open', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Alpha.md'))
    ok(dir, 'run', 'focus-note')
    ok(dir, 'press', 'Mod+F')
    await until(() => shown('.cm-find .cm-find__field'), Boolean)
    await composing('.cm-find .cm-find__field', 'Escape')
    expect(shown('.cm-find')).toBe(true)
    ok(dir, 'press', 'Escape')
    await until(() => shown('.cm-find'), (open) => !open)
  })

  it('leave Settings open', async () => {
    ok(dir, 'run', 'settings')
    await until(() => shown('.modal--settings input[placeholder="Search settings"]'), Boolean)
    await composing('.modal--settings input[placeholder="Search settings"]', 'Escape')
    expect(shown('.modal--settings')).toBe(true)
    ok(dir, 'press', 'Escape')
    await until(() => shown('.modal--settings'), (open) => !open)
  })

  it('leave zen mode on', async () => {
    const zen = (): boolean => evalIn("document.querySelector('.app').hasAttribute('data-zen')")
    ok(dir, 'run', 'zen-mode')
    await until(zen, Boolean)
    await composing('.cm-content', 'Escape', 'Escape')
    expect(zen()).toBe(true)
    ok(dir, 'press', 'Escape')
    ok(dir, 'press', 'Escape')
    await until(zen, (on) => !on)
  })
})
