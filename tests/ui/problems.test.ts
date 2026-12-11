/**
 * Problems in notes, as VS Code's Problems panel and squiggles (PROGRESS.md
 * decision 95): marks in the editor as you type, the panel over the whole
 * vault, the count in the status bar, and F8 to step through them.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(async () => {
  ok(dir, 'launch', '--vault', vault)
  await addNotesTo(dir, vault, {
    'Plan.md': '# Goals\nShip it ^ship\n',
    'Uses.md': 'See [[Plan#Goals]] and [[Plan#Gone]].\n\n- [ ] pay @2026-02-30\n',
    'Front.md': '---\nstart: 17:00\n---\nbody\n'
  })
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
  selection: { from: number; to: number; line: number } | null
}

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc

async function open(relPath: string): Promise<void> {
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => doc(), (d) => d.relPath === relPath && d.content !== null)
  await until(() => evalIn<boolean>("Boolean(document.querySelector('.cm-content .cm-line'))"), (shown) => shown)
}

/** Each problem marked in the focused editor, as `severity: message`; live preview may split one mark into several pieces. */
const marks = (): string[] =>
  evalIn<string[]>(
    `[...new Set([...document.querySelectorAll('.note[data-focused="true"] .cm-problem')].map((m) => m.className.match(/cm-problem--(\\w+)/)[1] + ': ' + m.getAttribute('title')))]`
  )

/** The panel's rows, as `note | Ln N | message`. */
const rows = (): string[] =>
  evalIn<string[]>(
    `[...document.querySelectorAll('.problems__row')].map((r) => r.closest('.problems__note').querySelector('.problems__title').textContent + ' | ' + r.querySelector('.problems__where').textContent + ' | ' + r.querySelector('.problems__message').textContent)`
  )

const statusCount = (): string => evalIn("document.querySelector('.status-bar__problems')?.getAttribute('aria-label') ?? ''")

describe('problems in a note', () => {
  it('marks a link to a missing heading and a date that is not on the calendar', async () => {
    await open('Uses.md')
    await until(marks, (m) => m.length === 2)
    expect(marks()).toEqual(['warning: "Plan" has no heading "Gone".', 'warning: 2026-02-30 is not a date, so the task has no due date.'])
  })

  it('marks a broken link as it is typed, before the note is saved', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Uses.md'), '{"keep":true}')
    ok(dir, 'select', String(doc().content.indexOf('\n\n')), '--text', doc().content)
    ok(dir, 'type', ' [[Plan^nope]]')
    await until(marks, (m) => m.some((x) => x.includes('no block ^nope')))
  })

  it('clears a link’s mark when the note it points at gets the heading', async () => {
    await open('Plan.md')
    ok(dir, 'select', '0', '--text', '# Goals\n# Gone\nShip it ^ship ^nope\n')
    await open('Uses.md')
    await until(marks, (m) => m.length === 1)
    expect(marks()).toEqual(['warning: 2026-02-30 is not a date, so the task has no due date.'])
  })
})

describe('the Problems panel', () => {
  it('lists every note’s problems, worst first, and counts them in the status bar', async () => {
    ok(dir, 'run', 'show-problems')
    await until(rows, (r) => r.some((x) => x.startsWith('Front')))
    expect(rows()).toEqual([
      'Front | Ln 2 | 17:00 is read as the number 1020. Write "17:00" to keep it a time.',
      'Uses | Ln 3 | 2026-02-30 is not a date, so the task has no due date.'
    ])
    await until(statusCount, (label) => label === '0 errors, 2 warnings')
  })

  it('opens a note at the problem when its row is clicked', async () => {
    ok(dir, 'click', 'css=.problems__row >> has=17:00 is read')
    await until(() => doc(), (d) => d.relPath === 'Front.md' && d.selection?.line === 2)
  })

  it('lists frontmatter that does not parse as an error, once the note is saved', async () => {
    ok(dir, 'select', '0', '--text', '---\ntags: [a\n---\nbody\n')
    await until(rows, (r) => r.some((x) => x.includes('does not parse')))
    expect(rows()[0]).toMatch(/^Front \| Ln 2 \| The frontmatter does not parse: /)
    await until(statusCount, (label) => label === '1 error, 1 warning')
  })

  it('opens from the status bar count', async () => {
    ok(dir, 'run', 'toggle-panel')
    ok(dir, 'click', 'css=.status-bar__problems')
    await until(rows, (r) => r.length > 0)
  })
})

describe('going to a problem', () => {
  it('steps through a note’s problems with F8 and back with Shift+F8, showing each message', async () => {
    await open('Uses.md')
    await until(marks, (m) => m.length === 1)
    ok(dir, 'select', '0', '--text', 'a [[Plan#Nope]]\nb\n- [ ] @2026-02-30\n')
    await until(marks, (m) => m.length === 2)
    const message = (): string => evalIn("document.querySelector('.cm-problem-peek')?.textContent ?? ''")
    ok(dir, 'press', 'F8')
    await until(() => doc().selection?.line, (line) => line === 1)
    await until(message, (m) => m.includes('no heading "Nope"'))
    ok(dir, 'press', 'F8')
    await until(() => doc().selection?.line, (line) => line === 3)
    await until(message, (m) => m.includes('not a date'))
    ok(dir, 'press', 'F8')
    await until(() => doc().selection?.line, (line) => line === 1)
    ok(dir, 'press', 'Shift+F8')
    await until(() => doc().selection?.line, (line) => line === 3)
    ok(dir, 'press', 'ArrowLeft')
    await until(message, (m) => m === '')
  })
})

describe('the Problems key', () => {
  it('opens the panel from a note while Mod+Shift+M still highlights there', async () => {
    await addNotesTo(dir, vault, { 'Keys.md': 'mark this word\n' })
    await open('Keys.md')
    ok(dir, 'call', 'setSidePanel', '"outline"')
    ok(dir, 'select', '5', '9')
    ok(dir, 'press', 'Mod+Shift+M')
    await until(() => doc().content, (text) => text === 'mark ==this== word\n')
    ok(dir, 'press', 'Mod+Shift+J')
    await until(() => ok(dir, 'state').sidePanel as string, (panel) => panel === 'problems')
  })
})

describe('frontmatter that does not parse, folded (decision 173)', () => {
  it('marks the properties chip with the problem, without a click to unfold it', async () => {
    await addNotesTo(dir, vault, { 'Broken.md': '---\ntags: [a\n---\nbody\n' })
    await open('Broken.md')
    ok(dir, 'press', 'Mod+End')
    const chip = (): { problem: boolean; title: string; text: string } | null =>
      evalIn(
        "(() => { const chip = document.querySelector('.note[data-focused=\"true\"] .cm-props'); return chip ? { problem: chip.classList.contains('cm-props--error'), title: chip.title, text: chip.textContent } : null })()"
      )
    await until(chip, (shown) => shown !== null && shown.problem, 10_000)
    expect(chip()!.title).toMatch(/^The frontmatter does not parse: /)
    expect(chip()!.text).toContain('1 problem')
  })
})
