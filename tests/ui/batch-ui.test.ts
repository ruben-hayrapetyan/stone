/**
 * The UI batch: the ten items of the UI review in PROGRESS.md, driven against
 * the real app. The numbers match that list.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until, KEYS } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T

describe('1. one name per note', () => {
  /** The text of each line the editor draws, top to bottom. */
  const shownLines = (): string[] =>
    evalIn(
      "[...document.querySelectorAll('.cm-content .cm-line')].map((line) => { const copy = line.cloneNode(true); copy.querySelectorAll('[contenteditable=false]').forEach((w) => w.remove()); return copy.textContent })"
    )
  const title = (): string =>
    evalIn("(() => { const t = document.querySelector('.note__title'); return t.value ?? t.textContent })()")

  it('hides a first heading that repeats the title, and opens on the body', async () => {
    await addNotes({ 'Names/Launch plan.md': '# Launch plan\n\nThe site goes live.\n' })
    ok(dir, 'call', 'openNote', '"Names/Launch plan.md"')
    await until(() => shownLines(), (lines) => lines.includes('The site goes live.'))
    expect(title()).toBe('Launch plan')
    expect(shownLines()).not.toContain('Launch plan')
    expect(shownLines()).not.toContain('# Launch plan')
    expect(ok(dir, 'doc').selection.line).toBe(3)
  })

  it('shows the heading again when the caret goes up to it, and hides it when the caret leaves', () => {
    ok(dir, 'click', 'has=The site goes live')
    ok(dir, 'press', KEYS.docStart)
    expect(ok(dir, 'doc').selection.line).toBe(1)
    expect(shownLines().some((line) => line.includes('Launch plan'))).toBe(true)
    ok(dir, 'press', KEYS.docEnd)
    expect(shownLines().some((line) => line.includes('Launch plan'))).toBe(false)
  })

  it('shows the heading when ArrowUp leaves the first line of the body', () => {
    ok(dir, 'click', 'has=The site goes live')
    ok(dir, 'press', 'Home')
    ok(dir, 'press', 'ArrowUp')
    expect(ok(dir, 'doc').selection.line).toBeLessThan(3)
    expect(shownLines().some((line) => line.includes('Launch plan'))).toBe(true)
  })

  it('leaves the file as it was', async () => {
    ok(dir, 'click', 'has=The site goes live')
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' Soon.')
    await until(() => ok(dir, 'doc', 'Names/Launch plan.md').content as string, (text) => text.includes('Soon.'))
    expect(ok(dir, 'doc', 'Names/Launch plan.md').content).toBe('# Launch plan\n\nThe site goes live. Soon.\n')
  })

  it('shows a first heading that says something else', async () => {
    await addNotes({ 'Names/Ideas.md': '# Things to try\n\nBody\n' })
    ok(dir, 'call', 'openNote', '"Names/Ideas.md"')
    await until(() => shownLines(), (lines) => lines.includes('Body'))
    expect(shownLines().some((line) => line.includes('Things to try'))).toBe(true)
  })

  it('names a journal note 30 Nov 2026 on its tab, in the breadcrumb and in the tree, and adds the weekday to its title', async () => {
    await addNotes({ 'Journal/2026-11-30.md': '# Monday\n\nSlept badly.\n' })
    ok(dir, 'call', 'openNote', '"Journal/2026-11-30.md"')
    await until(() => title(), (shown) => shown === 'Monday, 30 Nov 2026')
    expect(evalIn("document.querySelector('.tab--active .tab__label, .tab[aria-selected=true] .tab__label')?.textContent")).toBe('30 Nov 2026')
    expect(evalIn("document.querySelector('.note__crumb-file')?.textContent")).toBe('30 Nov 2026')
    expect(evalIn("[...document.querySelectorAll('.treerow__label')].some((l) => l.textContent === '30 Nov 2026')")).toBe(true)
    // Its own heading says something else, so it stays.
    expect(shownLines().some((line) => line.includes('Monday'))).toBe(true)
  })
})

describe('2. the tree’s numbers say what they count', () => {
  const folderRow = (name: string): string =>
    `[...document.querySelectorAll('.treerow--folder')].find((row) => row.querySelector('.treerow__label')?.textContent === '${name}')`
  const noteRow = (name: string): string =>
    `[...document.querySelectorAll('.treerow:not(.treerow--folder)')].find((row) => row.querySelector('.treerow__label')?.textContent === '${name}')`

  it('counts every note beneath a folder, in its subfolders too, and says so on hover', async () => {
    await addNotes({ 'Counted/Website/Launch.md': '# Launch\n', 'Counted/Website/Brief.md': '# Brief\n', 'Counted/Plan.md': '# Plan\n' })
    await until(() => evalIn<boolean>(`Boolean(${folderRow('Counted')})`), (shown) => shown)
    expect(evalIn(`${folderRow('Counted')}.querySelector('.treerow__count').textContent`)).toBe('3')
    expect(evalIn(`${folderRow('Counted')}.querySelector('.treerow__count').dataset.tip`)).toBe('3 notes')
  })

  it('shows a note’s open tasks as a task badge, not as a folder’s count', async () => {
    await addNotes({ 'Counted/Plan.md': '# Plan\n\n- [ ] one\n- [ ] two\n- [x] three\n' })
    ok(dir, 'call', 'openNote', '"Counted/Plan.md"')
    await until(() => evalIn<string | null>(`${noteRow('Plan')}?.querySelector('.treerow__tasks')?.textContent ?? null`), (text) => text === '2')
    expect(evalIn(`${noteRow('Plan')}.querySelector('.treerow__tasks').getAttribute('aria-label')`)).toBe('2 open tasks')
    expect(evalIn(`${noteRow('Plan')}.querySelector('.treerow__tasks svg') !== null`)).toBe(true)
    expect(evalIn(`${noteRow('Plan')}.querySelector('.treerow__count')`)).toBeNull()
  })

  it('says what the footer’s numbers are', () => {
    const footer = evalIn<string>("document.querySelector('.sidebar__foot--stats').textContent")
    expect(footer).toMatch(/^\d+ notes?\d+ open tasks?$/)
  })
})

describe('3. the page starts near the top', () => {
  /** How far the title sits below the top of the note's scrolling area, in pixels. */
  const titleDrop = (): number =>
    evalIn(
      "Math.round(document.querySelector('.note__title').getBoundingClientRect().top - document.querySelector('.note__scroll').getBoundingClientRect().top)"
    )

  it('puts the title within 72 px of the bar above it, leaving room for the icon and cover buttons', async () => {
    await addNotes({ 'Top/Short.md': 'Body\n' })
    ok(dir, 'call', 'openNote', '"Top/Short.md"')
    await until(() => titleDrop(), (drop) => drop > 0)
    expect(titleDrop()).toBeLessThanOrEqual(72)
    expect(titleDrop()).toBeGreaterThanOrEqual(40)
  })
})

describe('4. the page’s lines line up', () => {
  /** Where the first character of a line's own text starts, left to right, ignoring the editor's handles. */
  const textLeft = (has: string): number =>
    evalIn(`(() => {
      const line = [...document.querySelectorAll('.cm-content .cm-line')].find((l) => l.textContent.includes(${JSON.stringify(has)}))
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.parentElement.closest('[contenteditable=false]')) continue
        const at = node.textContent.search(/\\S/)
        if (at === -1) continue
        const range = document.createRange()
        range.setStart(node, at)
        range.setEnd(node, at + 1)
        return Math.round(range.getBoundingClientRect().left)
      }
      return null
    })()`)

  /** Each task line's height, and how far its checkbox sits below the line's top. */
  const taskBoxes = (): [number, number][] =>
    evalIn(`[...document.querySelectorAll('.cm-content .cm-line')].filter((l) => l.querySelector('.cm-checkbox')).map((l) => {
      const line = l.getBoundingClientRect()
      const box = l.querySelector('.cm-checkbox').getBoundingClientRect()
      return [Math.round(line.height), Math.round(box.top - line.top)]
    })`)

  const leaveEditor = (): void => {
    ok(dir, 'eval', 'document.activeElement?.blur()')
  }

  it('starts a heading’s words where a paragraph’s start', async () => {
    await addNotes({ 'Lines/Page.md': 'Intro paragraph\n\n## Tasks\n\n### Smaller\n\n- [ ] todo\n- [x] done\n- [/] doing\n- [-] cancelled\n\nThe **bold** end\n' })
    ok(dir, 'call', 'openNote', '"Lines/Page.md"')
    await until(() => taskBoxes().length, (n) => n === 4)
    leaveEditor()
    expect(textLeft('Tasks')).toBe(textLeft('Intro paragraph'))
    expect(textLeft('Smaller')).toBe(textLeft('Intro paragraph'))
  })

  it('draws every checkbox at the same height in lines of the same height, whatever the task’s state', () => {
    const boxes = taskBoxes()
    expect(new Set(boxes.map(([height]) => height)).size).toBe(1)
    expect(new Set(boxes.map(([, top]) => top)).size).toBe(1)
  })

  it('shows no markdown while the editor is not focused, even on the caret’s line', async () => {
    ok(dir, 'click', 'has=The bold end')
    // Once the click is over, as a click holds what is shown (decision 123).
    await until(() => evalIn<string>("[...document.querySelectorAll('.cm-content .cm-line')].find((l) => l.textContent.includes('end')).textContent"), (line) => line.includes('**bold**'))
    leaveEditor()
    expect(evalIn("[...document.querySelectorAll('.cm-content .cm-line')].find((l) => l.textContent.includes('end')).textContent")).not.toContain('**')
  })

  it('opens a note from the tree with its first line drawn, not as markdown', async () => {
    await addNotes({ 'Lines/Opened.md': 'A **strong** start\n' })
    ok(dir, 'click', 'css=.treerow >> text=Opened')
    await until(() => evalIn<string | null>("document.querySelector('.cm-content .cm-line')?.textContent ?? null"), (line) => line?.includes('start') === true)
    expect(evalIn("document.querySelector('.cm-content .cm-line').textContent")).not.toContain('**')
  })
})

describe('5. code blocks', () => {
  const headerLineHeight = (): number =>
    evalIn("Math.round(document.querySelector('.cm-codehead').closest('.cm-line').getBoundingClientRect().height)")

  it('draws the language bar as one short row', async () => {
    await addNotes({ 'Code/Block.md': 'Before\n\n```python\nprint(1)\n```\n\nAfter\n' })
    ok(dir, 'call', 'openNote', '"Code/Block.md"')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.cm-codehead'))"), (shown) => shown)
    ok(dir, 'eval', 'document.activeElement?.blur()')
    expect(headerLineHeight()).toBeLessThanOrEqual(36)
  })

  it('ends the block just under its last line of code while the closing fence is hidden', () => {
    expect(evalIn("Math.round(document.querySelector('.cm-line.tok-line-code-last').getBoundingClientRect().height)")).toBeLessThanOrEqual(20)
  })

  it('names the language once, in the bar at the top, not again by Run', async () => {
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.cm-run__bar'))"), (shown) => shown)
    expect(evalIn("document.querySelector('.cm-codehead__lang').textContent")).toBe('Python')
    expect(evalIn("document.querySelectorAll('.cm-run__lang').length")).toBe(0)
  })

  it('shows Copy plainly without the pointer over the block', () => {
    expect(evalIn("getComputedStyle(document.querySelector('.cm-codehead__copy')).opacity")).toBe('1')
  })
})

describe('6. quick open and the palette', () => {
  it('lists each note in quick open on one line, with its folder beside its name', async () => {
    await addNotes({ 'Quick/Alpha.md': '# Alpha\n', 'Quick/Beta.md': '# Beta\n' })
    ok(dir, 'press', 'Escape')
    ok(dir, 'press', 'Mod+P')
    await until(() => evalIn<number>("document.querySelectorAll('.palette .palette__row').length"), (n) => n > 2)
    const rows = evalIn<{ height: number; sameLine: boolean }[]>(`[...document.querySelectorAll('.palette .palette__row')].map((row) => {
      const name = row.querySelector('.palette__label').getBoundingClientRect()
      const folder = row.querySelector('.palette__sub').getBoundingClientRect()
      return { height: Math.round(row.getBoundingClientRect().height), sameLine: Math.abs(folder.bottom - name.bottom) < 4 && folder.left > name.left }
    })`)
    for (const row of rows) {
      expect(row.height).toBeLessThanOrEqual(36)
      expect(row.sameLine).toBe(true)
    }
    ok(dir, 'press', 'Escape')
  })

  it('starts a note’s excerpt in the palette after a heading that only repeats its name', async () => {
    await addNotes({ 'Excerpts/Launch day.md': '# Launch day\n\nThe site goes live.\n' })
    ok(dir, 'press', 'Mod+K')
    ok(dir, 'type', 'launch day')
    const sub = (): string | null =>
      evalIn("[...document.querySelectorAll('.palette .palette__row')].find((r) => r.textContent.startsWith('Launch day'))?.querySelector('.palette__sub')?.textContent ?? null")
    await until(() => sub(), (text) => text !== null)
    expect(sub()).toBe('Excerpts · The site goes live.')
    ok(dir, 'press', 'Escape')
  })

  it('keeps the text’s own symbols in an excerpt, and leaves out its comments (decision 180)', async () => {
    await addNotes({ 'Excerpts/Speeds.md': '# Speeds\n\nKeep speed > 3 in my_var. <!-- not for the list -->\n' })
    ok(dir, 'press', 'Mod+K')
    ok(dir, 'type', 'speeds')
    const sub = (): string | null =>
      evalIn("[...document.querySelectorAll('.palette .palette__row')].find((r) => r.textContent.startsWith('Speeds'))?.querySelector('.palette__sub')?.textContent ?? null")
    await until(() => sub(), (text) => text !== null)
    expect(sub()).toBe('Excerpts · Keep speed > 3 in my_var.')
    ok(dir, 'press', 'Escape')
  })
})

describe('7. context menus', () => {
  const menuLabels = (): string[] => evalIn("[...document.querySelectorAll('.ctx > .ctx__item, .ctx > .ctx__item--parent')].map((item) => item.querySelector('.truncate').textContent)")
  const openFolderMenu = async (name: string): Promise<void> => {
    await addNotes({ [`${name}/Loose.md`]: 'x\n' })
    ok(dir, 'press', 'Escape')
    await until(() => evalIn<boolean>(`[...document.querySelectorAll('.treerow--folder .treerow__label')].some((l) => l.textContent === ${JSON.stringify(name)})`), (shown) => shown)
    ok(dir, 'click', `css=.treerow--folder >> text=${name}`, '--right')
    await until(() => menuLabels().length, (n) => n > 0)
  }

  it('starts every item’s label at the same place, with or without an icon', async () => {
    await openFolderMenu('Menus')
    const lefts = evalIn<number[]>("[...document.querySelectorAll('.ctx > .ctx__item .truncate, .ctx > .ctx__item--parent .truncate')].map((el) => Math.round(el.getBoundingClientRect().left))")
    expect(lefts.length).toBeGreaterThan(3)
    expect(new Set(lefts).size).toBe(1)
    ok(dir, 'press', 'Escape')
  })

  it('offers a folder note in a new tab only when the folder has one', async () => {
    await openFolderMenu('Menus')
    expect(menuLabels()).toContain('Add a folder note')
    expect(menuLabels()).not.toContain('Open folder note in a new tab')
    ok(dir, 'press', 'Escape')

    await addNotes({ 'Menus/Menus.md': '# Menus\n' })
    await until(() => {
      ok(dir, 'click', 'css=.treerow--folder >> text=Menus', '--right')
      const labels = menuLabels()
      ok(dir, 'press', 'Escape')
      return labels
    }, (labels) => labels.includes('Open folder note'))
    await openFolderMenu('Menus')
    expect(menuLabels()).toContain('Open folder note in a new tab')
    ok(dir, 'press', 'Escape')
  })
})

describe('8. settings', () => {
  const navItems = (): string[] => evalIn("[...document.querySelectorAll('.settings__navitem')].map((item) => item.textContent)")
  const shownRows = (): string[] =>
    evalIn("[...document.querySelectorAll('.settings__pane .row')].filter((row) => row.checkVisibility()).map((row) => row.querySelector('b')?.textContent ?? '')")
  const shownSections = (): string[] =>
    evalIn("[...document.querySelectorAll('.settings__pane section')].filter((s) => s.checkVisibility()).map((s) => s.querySelector('.eyebrow').textContent)")
  const openSettings = async (): Promise<void> => {
    ok(dir, 'press', 'Escape')
    ok(dir, 'press', 'Mod+,')
    await until(() => navItems().length, (n) => n > 0)
  }

  it('lists its sections beside the settings, and starts in the search field', async () => {
    await openSettings()
    expect(navItems()).toEqual(expect.arrayContaining(['Vault', 'Appearance', 'Keyboard', 'Claude', 'Code', 'PDF export', 'Editing', 'Documents']))
    expect(evalIn("document.activeElement?.classList.contains('settings__search')")).toBe(true)
  })

  it('goes to a section when its name is clicked, and marks it as the one in view', async () => {
    ok(dir, 'click', 'css=.settings__nav >> text=Claude')
    await until(
      () => evalIn<number>(`(() => {
        const pane = document.querySelector('.settings__pane')
        const section = [...pane.querySelectorAll('section')].find((s) => s.querySelector('.eyebrow').textContent === 'Claude')
        return Math.round(Math.abs(section.getBoundingClientRect().top - pane.getBoundingClientRect().top))
      })()`),
      (gap) => gap <= 24
    )
    await until(() => evalIn("document.querySelector('.settings__navitem[aria-current=true]')?.textContent"), (name) => name === 'Claude')
  })

  it('shows only the settings that match a search, and says so when none do', async () => {
    ok(dir, 'click', 'css=.settings__search')
    ok(dir, 'type', 'typeface')
    await until(() => shownRows(), (rows) => rows.length === 1)
    expect(shownRows()).toEqual(['Editor typeface'])
    expect(shownSections()).toEqual(['Appearance'])
    ok(dir, 'type', 'zzq')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.settings__empty')?.checkVisibility())"), (shown) => shown)
  })

  it('finds a setting by the name VS Code gives it (decision 186)', async () => {
    const finds = async (words: string, rows: string[]): Promise<void> => {
      ok(dir, 'click', 'css=.settings__search')
      ok(dir, 'press', 'Mod+A')
      ok(dir, 'type', words)
      await until(() => shownRows(), (shown) => shown.join('|') === rows.join('|'))
    }
    await finds('font', ['Editor text size', 'Editor typeface'])
    await finds('font size', ['Editor text size'])
    await finds('color theme', ['Theme'])
    await finds('local history', ['Keep earlier versions'])
  })

  it('clears the search with Escape before closing on the next', async () => {
    ok(dir, 'press', 'Escape')
    expect(evalIn("document.querySelector('.settings__search').value")).toBe('')
    expect(shownRows().length).toBeGreaterThan(10)
    ok(dir, 'press', 'Escape')
    await until(() => navItems().length, (n) => n === 0)
  })

  it('names every section in its list, and finds the debuggers under Code (decision 161)', async () => {
    await openSettings()
    expect(navItems().filter((name) => !name?.trim())).toEqual([])
    ok(dir, 'type', 'debuggers')
    await until(() => shownRows(), (rows) => rows.includes('Debuggers'))
    expect(evalIn<string[]>("[...document.querySelectorAll('.settings__navitem')].filter((item) => !item.hidden).map((item) => item.textContent)")).toEqual(['Code'])
    ok(dir, 'press', 'Escape')
    ok(dir, 'press', 'Escape')
  })

  it('puts the theme back when it closes on Escape with a theme previewed (decision 161)', async () => {
    const theme = (): string => evalIn('document.documentElement.dataset.theme')
    ok(dir, 'call', 'updateSettings', '{"theme":"dark"}')
    await until(theme, (painted) => painted === 'dark')
    await openSettings()
    ok(dir, 'hover', 'css=.settings-themes >> text=Tango')
    await until(theme, (painted) => painted === 'tango')
    ok(dir, 'press', 'Escape')
    await until(() => navItems().length, (n) => n === 0)
    await until(theme, (painted) => painted === 'dark')
    ok(dir, 'call', 'updateSettings', '{"theme":"system"}')
  })

  it('puts the vault folder’s two buttons side by side, the same size', async () => {
    await openSettings()
    const boxes = evalIn<{ top: number; height: number }[]>(`[...[...document.querySelectorAll('.settings__pane .row')]
      .find((row) => row.querySelector('b')?.textContent === 'Folder').querySelectorAll('button')]
      .map((b) => { const r = b.getBoundingClientRect(); return { top: Math.round(r.top), height: Math.round(r.height) } })`)
    expect(boxes).toHaveLength(2)
    expect(boxes[0]).toEqual(boxes[1])
    ok(dir, 'press', 'Escape')
  })
})

describe('10. error messages', () => {
  it('says a mistake in Stone is a bug, in words, with the original kept as details', () => {
    ok(dir, 'press', 'Escape')
    const toasts: { message: string; tone: string }[] = ok(dir, 'call', 'updateSettings').events.toasts
    const error = toasts.find((t) => t.tone === 'error')
    // The details are whatever JavaScript said; only that they follow the plain sentence matters here.
    expect(error?.message).toMatch(/^Stone ran into a bug, so that didn’t work\. Details: (Cannot read properties of undefined|Cannot convert undefined or null to object)/)
  })
})
