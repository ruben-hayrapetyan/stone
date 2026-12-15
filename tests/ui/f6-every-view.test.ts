/**
 * F6 reaches the view in front in every view, and lands in the side panel's content (PROGRESS.md decision 635, the
 * fourth audit's settings-keys 9). In the boards, views, library and trash F6 went to the status bar and stayed
 * there, as only the notes view's panes counted as the main region; the keyboard had to Tab through the title bar
 * to reach the view. In the notes view the side panel's stop was its Close button, so the next Enter closed the
 * panel instead of going into it. VS Code's F6 visits every part on screen and lands inside it.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, { 'Home.md': '# Home\n\n## First\n\nText.\n\n## Second\n\nMore.\n' })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const region = (): string | null =>
  evalIn(`(() => {
    const at = document.activeElement
    if (!at || at === document.body) return null
    if (at.closest('.pane__card')) return 'view'
    if (at.closest('.inspector__scroll')) return 'panel content'
    if (at.closest('.inspector')) return 'panel head'
    if (at.closest('.status-bar')) return 'status'
    return 'elsewhere'
  })()`)
const press = async (key: string, expected: string): Promise<void> => {
  ok(dir, 'press', key)
  await until(region, (now) => now === expected, 3000)
}

describe('F6 outside the notes view (decision 635)', () => {
  for (const view of ['view-canvas', 'view-views', 'view-library', 'view-trash']) {
    it(`goes between the view and the status bar in ${view}`, async () => {
      ok(dir, 'run', view)
      ok(dir, 'eval', '(document.activeElement)?.blur()')
      await press('F6', 'view')
      await press('F6', 'status')
      await press('F6', 'view')
      await press('Shift+F6', 'status')
    })
  }
})

describe('F6 into the side panel (decision 635)', () => {
  it('lands in the panel’s content, past its Close button', async () => {
    ok(dir, 'run', 'view-notes')
    ok(dir, 'call', 'openNote', JSON.stringify('Home.md'), '{"keep":true}')
    ok(dir, 'run', 'outline')
    await until(() => ok(dir, 'state', 'panelOpen').panelOpen as boolean, Boolean)
    ok(dir, 'run', 'focus-note')
    await until(() => evalIn<boolean>(`document.activeElement?.classList.contains('cm-content') ?? false`), Boolean)
    await press('F6', 'panel content')
    expect(evalIn<string>(`document.activeElement?.getAttribute('aria-label') ?? ''`)).not.toBe('Close panel')
  })
})
