/**
 * The start page (PROGRESS.md decision 108): with nothing open, the editor
 * shows ways to start, the notes worked on lately, what is waiting today and
 * the starred notes, each section only when it has something in it. A vault
 * with no notes gets a welcome instead.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()
const empty = newSession()
// newSession seeds its vault with notes; this one has to start with none.
const blank = path.join(empty.dir, 'blank')

const iso = (date: Date): string =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
const today = iso(new Date())

beforeAll(() => {
  writeVault(vault, {
    'Alpha.md': '# Alpha\n',
    'Work/Beta.md': '# A heading that is not its name\n',
    'Tasks.md': `# Tasks\n\n- [ ] Pay the rent 📅 ${today}\n- [ ] Some day, maybe\n- [x] Already done 📅 ${today}\n`
  })
  fs.mkdirSync(blank)
  ok(dir, 'launch', '--vault', vault)
  ok(empty.dir, 'launch', '--vault', blank)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
  ctl(empty.dir, 'quit')
})

const evalIn = <T>(session: string, js: string): T => ok(session, 'eval', js).value as T
const sections = (session = dir): string[] =>
  evalIn(session, `[...document.querySelectorAll('.start h2')].map((h) => h.textContent.trim())`)
const rowsIn = (section: string): string[] =>
  evalIn(
    dir,
    `[...document.querySelectorAll('.start__section[data-section="${section}"] .start__title, .start__section[data-section="${section}"] .task__text')].map((el) => el.innerText.trim())`
  )
const activeNote = (): string | null => ok(dir, 'state').activeRelPath ?? null

function closeEverything(): void {
  const tabs = (): { id: string }[] => ok(dir, 'state').panes[0].tabs
  for (const tab of tabs()) ok(dir, 'call', 'closeTab', '0', JSON.stringify(tab.id))
}

describe('the start page', () => {
  it('shows with nothing open, with ways to start and their keys', async () => {
    closeEverything()
    await until(() => sections(), (names) => names.includes('Start'), 15_000)
    const actions = evalIn<string[]>(dir, `[...document.querySelectorAll('.start__action')].map((a) => a.innerText.replace(/\\s+/g, ' ').trim())`)
    expect(actions[0]).toMatch(/^New note (⌘N|Ctrl\+N)$/)
    expect(actions.some((action) => action.startsWith('Search or jump to'))).toBe(true)
  })

  it('lists the notes worked on lately, the tasks waiting today and the starred notes', async () => {
    ok(dir, 'call', 'toggleFavorite', '"Work/Beta.md"')
    ok(dir, 'call', 'openNote', '"Alpha.md"')
    closeEverything()
    await until(() => sections(), (names) => ['Start', 'Recent', 'Today', 'Starred'].every((name) => names.includes(name)), 15_000)
    expect(rowsIn('recent')[0]).toBe('Alpha')
    expect(rowsIn('today')).toEqual(['Pay the rent'])
    expect(rowsIn('starred')).toEqual(['Beta'])
  })

  it('opens a note clicked in Starred or Recent', async () => {
    ok(dir, 'click', 'css=.start__section[data-section="starred"] .start__title')
    await until(activeNote, (relPath) => relPath === 'Work/Beta.md')
    closeEverything()
    await until(() => rowsIn('recent')[0], (first) => first === 'Beta')
    ok(dir, 'click', 'css=.start__section[data-section="recent"] .start__row:nth-child(2)')
    await until(activeNote, (relPath) => relPath === 'Alpha.md')
  })

  it('ticks a task off from Today, and the section goes once nothing is waiting', async () => {
    closeEverything()
    await until(() => rowsIn('today'), (rows) => rows.length === 1)
    ok(dir, 'click', 'css=.start__section[data-section="today"] .task__box')
    await until(() => sections(), (names) => !names.includes('Today'))
  })

  it('starts a new note from its button', async () => {
    const before = (ok(dir, 'state').notes as number)
    ok(dir, 'click', 'css=.start__action:first-child')
    await until(() => evalIn<boolean>(dir, `document.querySelector('.modal--prompt .field') !== null`), (open) => open)
    ok(dir, 'type', 'Started here')
    ok(dir, 'press', 'Enter')
    await until(() => (ok(dir, 'state').notes as number), (count) => count === before + 1, 10_000)
    await until(activeNote, (relPath) => relPath?.endsWith('Started here.md') === true)
  })

  it('welcomes a vault with no notes, with Start and nothing else', async () => {
    await until(() => sections(empty.dir), (names) => names.length > 0, 15_000)
    expect(sections(empty.dir)).toEqual(['Start'])
    const welcome = evalIn<string>(empty.dir, `document.querySelector('.start__welcome')?.innerText ?? ''`)
    expect(welcome).toMatch(/no notes yet/)
  })
})

describe('the start page with one column, and no other vault (decision 171)', () => {
  const actions = (): string[] =>
    evalIn(empty.dir, `[...document.querySelectorAll('.start button')].map((b) => b.innerText.replace(/\\s+/g, ' ').trim())`)

  it('offers to open a folder once, and no recent vault while there is none to open', () => {
    const labels = actions()
    expect(labels.filter((label) => /open a folder/i.test(label))).toHaveLength(1)
    expect(labels.some((label) => label.startsWith('Open another vault'))).toBe(false)
  })

  it('keeps each key near its action in a wide window', () => {
    ok(empty.dir, 'resize', '1600x900')
    const gaps = evalIn<number[]>(
      empty.dir,
      `[...document.querySelectorAll('.start__action')].map((b) => b.querySelector('.start__key').getBoundingClientRect().left - b.querySelector('.start__action-label').getBoundingClientRect().right)`
    )
    expect(Math.max(...gaps)).toBeLessThan(320)
  })

  it('offers to open a folder from the recent vaults when there is no other', async () => {
    ok(empty.dir, 'run', 'open-recent-vault')
    await until(() => evalIn<string>(empty.dir, `document.querySelector('.palette__empty')?.innerText ?? ''`), (text) => text !== '')
    const asked = (): number => (ok(empty.dir, 'dialogs').dialogs as Array<{ kind: string }>).filter((entry) => entry.kind === 'showOpenDialog').length
    const before = asked()
    ok(empty.dir, 'click', 'css=.palette >> text=Open a folder…')
    await until(asked, (count) => count === before + 1, 10_000)
  })
})
