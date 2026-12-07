/**
 * The tabs and navigation items left over from the 2026-11-30 audit (PROGRESS.md
 * decision 124). Two notes with one name had identical tabs, and tabs had no
 * name for a screen reader; nothing showed which split was active; splitting
 * past the limit did nothing and said nothing; a narrow split cut its title off
 * mid-word and piled its header up; a link's preview card could come up after
 * the click that followed it; a search hit put the caret at the start of its
 * line; and a double-click in the tree left the keyboard there.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const LONG_TITLE = 'Beta Specification Document'

beforeAll(() => {
  writeVault(vault, {
    'Glossary.md': '# Glossary\n\nRoot glossary. See [[Home]] for more.\n',
    'reference/Glossary.md': '# Glossary\n\nReference glossary.\n',
    'Home.md': '# Home\n\nWelcome home.\n',
    [`Projects/Alpha Team/${LONG_TITLE}.md`]: `# ${LONG_TITLE}\n\nSpec body with section 15 in it.\n\n# Overview\n\nMore.\n`
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Pane {
  tabs: { relPath: string }[]
  active: number
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const panes = (): Pane[] => ok(dir, 'state', 'panes').panes as Pane[]
const activeRelPath = (): string | null => ok(dir, 'state', 'activeRelPath').activeRelPath as string | null
const messages = (): string[] => (ok(dir, 'state', 'toasts').toasts as { message: string }[]).map((t) => t.message)
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** Back to one split, so each scenario starts from the same layout. */
const onePane = async (): Promise<void> => {
  for (let n = panes().length; n > 1; n--) ok(dir, 'call', 'closePane', String(n - 1))
  await until(() => panes().length, (count) => count === 1)
}

const open = async (relPath: string, opts: Record<string, unknown> = { keep: true }): Promise<void> => {
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), JSON.stringify(opts))
  await until(activeRelPath, (active) => active === relPath)
}

describe('1. tabs', () => {
  interface TabShown {
    name: string
    folder: string | null
    label: string | null
    tip: string | null
  }
  const tabs = (): TabShown[] =>
    evalIn(`[...document.querySelectorAll('.panes__pane[data-active="true"] [role=tab]')].map((tab) => ({
      name: tab.querySelector('.tab__name')?.textContent ?? null,
      folder: tab.querySelector('.tab__folder')?.textContent ?? null,
      label: tab.getAttribute('aria-label'),
      tip: tab.dataset.tip ?? null
    }))`)

  it('shows the folder after the name of each note whose name another tab shares, and only those', async () => {
    await onePane()
    await open('Glossary.md')
    await open('reference/Glossary.md', { newTab: true, keep: true })
    await open('Home.md', { newTab: true, keep: true })
    await until(tabs, (shown) => shown.length === 3)
    expect(tabs()).toEqual([
      { name: 'Glossary', folder: 'Vault root', label: 'Glossary, Vault root', tip: 'Glossary.md' },
      { name: 'Glossary', folder: 'reference', label: 'Glossary, reference', tip: 'reference/Glossary.md' },
      { name: 'Home', folder: null, label: 'Home', tip: 'Home.md' }
    ])
  })

  it('names a preview tab as one for a screen reader', async () => {
    await open(`Projects/Alpha Team/${LONG_TITLE}.md`, {})
    await until(tabs, (shown) => shown.some((tab) => tab.label === `${LONG_TITLE}, preview`))
  })
})

describe('2. which split is active', () => {
  /** Each split's front tab: whether it carries the accent line, and its text colour. */
  const fronts = (): { marked: boolean; color: string }[] =>
    evalIn(`[...document.querySelectorAll('.panes__pane')].map((pane) => {
      const style = getComputedStyle(pane.querySelector('[role=tab][aria-selected="true"]'))
      return { marked: style.boxShadow !== 'none', color: style.color }
    })`)

  it('marks the front tab of the active split, and dims the front tabs of the others', async () => {
    await onePane()
    await open('Home.md')
    expect(fronts()).toEqual([expect.objectContaining({ marked: false })])

    ok(dir, 'call', 'splitPane', '"right"')
    await until(() => panes().length, (count) => count === 2)
    const [left, right] = fronts()
    expect([left.marked, right.marked]).toEqual([false, true])
    expect(left.color).not.toBe(right.color)

    ok(dir, 'call', 'focusPane', '0')
    await until(fronts, (shown) => shown[0].marked && !shown[1].marked)
  })
})

describe('3. splitting past the limit', () => {
  it('says there are six splits at most, from the key and from the button', async () => {
    await onePane()
    await open('Home.md')
    for (let i = 0; i < 5; i++) ok(dir, 'call', 'splitPane', '"down"')
    await until(() => panes().length, (count) => count === 6)

    ok(dir, 'run', 'split')
    await until(messages, (shown) => shown.includes('Six splits at most. Close one to split again.'))
    expect(panes()).toHaveLength(6)

    ok(dir, 'call', 'dismissAllToasts')
    ok(dir, 'click', 'css=.panes__pane[data-active="true"] [aria-label="Split the editor"]')
    await until(messages, (shown) => shown.includes('Six splits at most. Close one to split again.'))
    expect(panes()).toHaveLength(6)
  })

  it('says to split down when four splits stand side by side', async () => {
    await onePane()
    for (let i = 0; i < 3; i++) ok(dir, 'call', 'splitPane', '"right"')
    await until(() => panes().length, (count) => count === 4)
    ok(dir, 'run', 'split')
    await until(messages, (shown) => shown.includes('Four splits side by side at most. Split down instead.'))
    expect(panes()).toHaveLength(4)
  })
})

describe('4. a narrow split', () => {
  /** Header items that sit on one another, crumbs that wrap, or items past the header's end. */
  const crowding = (): string[] =>
    evalIn(`[...document.querySelectorAll('.note__head')].flatMap((head, index) => {
      const shown = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 }
      const items = [...head.querySelectorAll('.note__nav > *, .note__crumbs > svg, .note__crumbs > b, .note__crumb-link, .note__crumb-sep, .note__crumb-file, .note__crumb-self, .note__status > *')].filter(shown)
      const name = (el) => (el.textContent || el.getAttribute('aria-label') || el.className).trim().slice(0, 20)
      const problems = []
      const end = head.getBoundingClientRect().right
      items.forEach((a, i) => {
        const ra = a.getBoundingClientRect()
        if (ra.right > end + 1) problems.push(index + ': ' + name(a) + ' past the end')
        items.slice(i + 1).forEach((b) => {
          const rb = b.getBoundingClientRect()
          const across = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left)
          const down = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top)
          if (across > 1 && down > 1) problems.push(index + ': ' + name(a) + ' on ' + name(b))
        })
      })
      if (head.querySelector('.note__crumbs').getBoundingClientRect().height > 30) problems.push(index + ': crumbs wrap')
      return problems
    })`)

  it('keeps its header in one row with nothing on top of anything, and shows every word of its title', async () => {
    await onePane()
    await open(`Projects/Alpha Team/${LONG_TITLE}.md`)
    ok(dir, 'call', 'splitPane', '"right"')
    await until(() => panes().length, (count) => count === 2)
    // Two splits have room for the save state's word as well as its dot.
    await until(
      () => evalIn<boolean[]>("[...document.querySelectorAll('.note__saved')].map((word) => word.getBoundingClientRect().width > 0)"),
      (shown) => shown.length === 2 && shown.every(Boolean)
    )
    ok(dir, 'call', 'splitPane', '"right"')
    await until(() => panes().length, (count) => count === 3)
    // The root note in the first split, whose header read "Vault root" on two lines over its neighbours.
    await open('Home.md', { pane: 0, keep: true })
    ok(dir, 'run', 'outline')
    await until(() => ok(dir, 'state', 'panelOpen').panelOpen as boolean, Boolean)
    // The panel's width comes in over its opening animation.
    await pause(400)

    expect(crowding()).toEqual([])
    const title = evalIn<{ text: string; wide: number; shown: number; tall: number; height: number; widestWord: number }>(`(() => {
      const t = document.querySelector('.panes__pane[data-pane-index="2"] .note__title')
      const style = getComputedStyle(t)
      const pen = document.createElement('canvas').getContext('2d')
      pen.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
      const widestWord = Math.max(...t.value.split(' ').map((word) => pen.measureText(word).width))
      return { text: t.value, wide: t.scrollWidth, shown: t.clientWidth, tall: t.scrollHeight, height: t.clientHeight, widestWord }
    })()`)
    expect(title.text).toBe(LONG_TITLE)
    expect(title.wide).toBeLessThanOrEqual(title.shown + 1)
    expect(title.tall).toBeLessThanOrEqual(title.height + 1)
    // Wrapped between its words, not through them.
    expect(title.widestWord).toBeLessThanOrEqual(title.shown)
    // Made smaller, it still leads the note's own headings.
    const sizes = evalIn<{ title: number; heading: number }>(`(() => {
      const pane = document.querySelector('.panes__pane[data-pane-index="2"]')
      const size = (el) => parseFloat(getComputedStyle(el).fontSize)
      return { title: size(pane.querySelector('.note__title')), heading: size(pane.querySelector('.cm-content .tok-h1')) }
    })()`)
    expect(sizes.title).toBeGreaterThanOrEqual(sizes.heading)
  })
})

describe('5. a link’s preview card', () => {
  const card = (): boolean => evalIn("Boolean(document.querySelector('.hovercard'))")

  it('does not come up after a click has followed the link', async () => {
    await onePane()
    await open('Glossary.md')
    ok(dir, 'click', 'css=.cm-content [data-wikilink]')
    await until(activeRelPath, (active) => active === 'Home.md')
    // Past the hover delay, when a card from the pointer's arrival would show.
    await pause(800)
    expect(card()).toBe(false)
  })

  it('still comes up for a link the pointer rests on', async () => {
    await open('Glossary.md')
    ok(dir, 'hover', 'css=.cm-content [data-wikilink]')
    await until(card, Boolean)
  })
})

describe('6. a search hit', () => {
  it('opens its note with the matched words selected', async () => {
    await onePane()
    await open('Home.md')
    ok(dir, 'run', 'search')
    ok(dir, 'type', 'section 15', '--into', 'css=.searchview__input')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.hit__line'))"), Boolean)
    ok(dir, 'click', 'css=.hit__line')
    await until(activeRelPath, (active) => active === `Projects/Alpha Team/${LONG_TITLE}.md`)
    await until(
      () => {
        const { content, selection } = ok(dir, 'doc') as { content: string; selection: { from: number; to: number } }
        return content.slice(selection.from, selection.to)
      },
      (selected) => selected === 'section 15'
    )
  })
})

describe('7. a double-click in the tree', () => {
  it('puts the keyboard in the note it opened', async () => {
    await onePane()
    await open('Glossary.md')
    ok(dir, 'click', 'css=.sidebar__list [data-treerow] >> text=Home', '--double')
    await until(activeRelPath, (active) => active === 'Home.md')
    await until(() => evalIn<boolean>("document.activeElement?.classList.contains('cm-content') ?? false"), Boolean)
  })
})
