/**
 * The third batch: tabs, navigation and files, driven against the real app.
 * The numbers match the batch's list in PROGRESS.md.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

const openTabs = async (paths: string[]): Promise<void> => {
  ok(dir, 'press', 'Escape')
  for (const p of paths) ok(dir, 'call', 'openNote', JSON.stringify(p), '{"newTab":true}')
  await until(() => evalIn<string[]>("[...document.querySelectorAll('[data-tab] .tab__label')].map((l) => l.textContent)"), (tabs) => paths.every((p) => tabs.includes(p.split('/').pop()!.replace('.md', ''))))
}
/** Close a tab with its own ×, which shows while the pointer is over the tab. */
const clickClose = async (label: string): Promise<void> => {
  await until(() => {
    ok(dir, 'hover', `css=[data-tab] >> text=${label}`)
    return evalIn<boolean>(`Boolean(document.querySelector('[aria-label="Close ${label}"]')?.checkVisibility({ opacityProperty: true }))`)
  }, (shown) => shown)
  ok(dir, 'click', `css=[aria-label="Close ${label}"]`)
}
const tabs = (): string[] => evalIn("[...document.querySelectorAll('[data-tab] .tab__label')].map((l) => l.textContent)")
const state = (): { activeRelPath: string; panes: { tabs: { id: string }[] }[] } => ok(dir, 'state')

/** Start from no tabs, closing every tab in every pane through the store. */
function closeAllTabs(): void {
  for (;;) {
    const pane = state().panes.findIndex((p) => p.tabs.length > 0)
    if (pane === -1) return
    ok(dir, 'call', 'closeTab', String(pane), JSON.stringify(state().panes[pane].tabs[0].id))
  }
}

describe('1. closing a tab beside the one being read', () => {
  it('keeps showing the note being read when a tab to its left is closed', async () => {
    await addNotes({ 'Close/A.md': 'alpha text\n', 'Close/B.md': 'beta text\n', 'Close/C.md': 'gamma text\n' })
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    ok(dir, 'click', 'css=[data-tab] >> text=B')
    await until(() => state().activeRelPath, (p) => p === 'Close/B.md')
    await clickClose('A')
    await until(() => tabs(), (t) => !t.includes('A'))
    expect(state().activeRelPath).toBe('Close/B.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('beta text'))
    expect(evalIn("document.querySelector('[data-tab][aria-selected=true] .tab__label').textContent")).toBe('B')
  })

  it('shows the tab to the right when the tab being read is closed', async () => {
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    ok(dir, 'click', 'css=[data-tab] >> text=B')
    await until(() => state().activeRelPath, (p) => p === 'Close/B.md')
    await clickClose('B')
    await until(() => state().activeRelPath, (p) => p === 'Close/C.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('gamma text'))
  })
})

describe('2. Close others and Close to the right', () => {
  const menuOn = (label: string): void => {
    ok(dir, 'click', `css=[data-tab] >> text=${label}`, '--right')
  }

  it('Close others shows the tab it was chosen on, and loads its note', async () => {
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    menuOn('B')
    ok(dir, 'click', 'text=Close others')
    await until(() => tabs(), (t) => t.length === 1)
    expect(tabs()).toEqual(['B'])
    expect(state().activeRelPath).toBe('Close/B.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('beta text'))
  })

  it('Close to the right shows the tab it was chosen on when the one being read was closed', async () => {
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    menuOn('A')
    ok(dir, 'click', 'text=Close to the right')
    await until(() => tabs(), (t) => t.length === 1)
    expect(state().activeRelPath).toBe('Close/A.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('alpha text'))
  })

  it('Close to the right keeps the note being read when it is not among those closed', async () => {
    closeAllTabs()
    await openTabs(['Close/A.md', 'Close/B.md', 'Close/C.md'])
    ok(dir, 'click', 'css=[data-tab] >> text=A')
    await until(() => state().activeRelPath, (p) => p === 'Close/A.md')
    menuOn('B')
    ok(dir, 'click', 'text=Close to the right')
    await until(() => tabs(), (t) => t.length === 2)
    expect(state().activeRelPath).toBe('Close/A.md')
  })
})

describe('3. where a note opens on the page', () => {
  const long = (name: string): string => `# ${name}\n\n${Array.from({ length: 200 }, (_, i) => `Line ${i} of ${name}.\n\n`).join('')}`
  const scrollTop = (): number => evalIn("Math.round(document.querySelector('.note__scroll').scrollTop)")
  const openAndScroll = async (relPath: string, top: number): Promise<void> => {
    ok(dir, 'call', 'openNote', JSON.stringify(relPath))
    await until(() => state().activeRelPath, (p) => p === relPath)
    await until(() => evalIn<number>("document.querySelector('.note__scroll').scrollHeight"), (h) => h > top + 1000)
    ok(dir, 'eval', `document.querySelector('.note__scroll').scrollTop = ${top}`)
    await until(() => scrollTop(), (t) => t === top)
  }

  it('opens a different note at its top, not where the last one was scrolled to', async () => {
    await addNotes({ 'Scroll/First.md': long('First'), 'Scroll/Second.md': long('Second') })
    closeAllTabs()
    await openAndScroll('Scroll/First.md', 2000)
    ok(dir, 'call', 'openNote', '"Scroll/Second.md"')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/Second.md')
    await until(() => evalIn<string>("document.querySelector('.cm-content').innerText"), (text) => text.includes('of Second'))
    expect(scrollTop()).toBe(0)
  })

  it('goes back to a note where it was left', async () => {
    closeAllTabs()
    await openAndScroll('Scroll/First.md', 1500)
    ok(dir, 'call', 'openNote', '"Scroll/Second.md"')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/Second.md')
    ok(dir, 'call', 'goBack')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/First.md')
    await until(() => scrollTop(), (t) => Math.abs(t - 1500) < 30)
  })

  it('shows each tab where it was left when switching between them', async () => {
    closeAllTabs()
    ok(dir, 'call', 'openNote', '"Scroll/First.md"', '{"newTab":true}')
    await openAndScroll('Scroll/First.md', 1200)
    ok(dir, 'call', 'openNote', '"Scroll/Second.md"', '{"newTab":true}')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/Second.md')
    await until(() => scrollTop(), (t) => t === 0)
    ok(dir, 'click', 'css=[data-tab] >> text=First')
    await until(() => state().activeRelPath, (p) => p === 'Scroll/First.md')
    await until(() => scrollTop(), (t) => Math.abs(t - 1200) < 30)
  })
})
