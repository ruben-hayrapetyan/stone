/**
 * Basics of files and the app the friction log still had open (PROGRESS.md
 * decision 119): where a new note goes, names that lost characters on the
 * way to disk, "Move to", the side panel after a relaunch, a vault that
 * can't be opened, and the side panels the palette couldn't reach.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  writeVault(vault, {
    'Projects/Plan.md': '# Plan\n',
    'Projects/2027/Goals.md': '# Goals\n',
    'Archive/Old.md': '# Old\n',
    'Top.md': '# Top\n'
  })
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const onDisk = (rel: string): boolean => fs.existsSync(path.join(vault, rel))
const promptText = (): string => evalIn("document.querySelector('.modal--prompt')?.innerText ?? ''")
const promptOpen = (): boolean => evalIn("document.querySelector('.modal--prompt') !== null")
const state = <T>(key: string): T => ok(dir, 'state', key)[key] as T

async function answerPrompt(title: string, text: string): Promise<void> {
  await until(promptText, (shown) => shown.includes(title))
  ok(dir, 'press', 'Mod+a')
  ok(dir, 'type', text)
  ok(dir, 'press', 'Enter')
}

/** Escape closes an open suggestion list before the prompt, so it is pressed until the prompt has gone. */
async function dismissPrompt(): Promise<void> {
  await until(
    () => {
      if (promptOpen()) ok(dir, 'press', 'Escape')
      return promptOpen()
    },
    (open) => !open
  )
}

describe('1. a new note', () => {
  it('goes into the folder selected in the tree, with nothing open', async () => {
    await until(() => evalIn<boolean>(`document.querySelector('.sidebar [data-path="Archive"]') !== null`), (shown) => shown)
    expect(state<string | null>('activeRelPath')).toBeNull()
    ok(dir, 'click', 'css=.sidebar [data-path="Archive"]')
    ok(dir, 'run', 'new-note')
    await answerPrompt('New note', 'Fresh')
    await until(() => onDisk('Archive/Fresh.md'), (made) => made)
  })

  it('goes into the folder of a note selected in the tree, over the open note’s', async () => {
    ok(dir, 'call', 'openNote', JSON.stringify('Top.md'), '{"keep":true}')
    await until(() => state<string | null>('activeRelPath'), (open) => open === 'Top.md')
    ok(dir, 'click', 'css=.sidebar [data-path="Projects"]')
    ok(dir, 'run', 'new-note')
    await answerPrompt('New note', 'Beside the plan')
    await until(() => onDisk('Projects/Beside the plan.md'), (made) => made)
  })
})

describe('2. a name with characters a file or a link can’t hold', () => {
  it('is refused in the box, saying why, rather than written without them', async () => {
    ok(dir, 'run', 'new-note')
    await answerPrompt('New note', 'Q#1')
    await until(promptText, (shown) => shown.includes('can’t contain #'))
    ok(dir, 'press', 'Escape')
    await until(promptOpen, (open) => !open)
    expect(fs.readdirSync(path.join(vault, 'Projects'))).not.toContain('Q1.md')
  })
})

describe('3. Move to', () => {
  it('offers every folder but the note’s own, and narrows as you type', async () => {
    ok(dir, 'click', 'css=.sidebar [data-path="Projects/Plan.md"]', '--right')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Move to…')
    await until(promptText, (shown) => shown.includes('Move “Plan” to'))
    const offered = (): string[] => evalIn("[...document.querySelectorAll('.modal--prompt [role=option]')].map((o) => o.textContent)")
    await until(offered, (options) => options.length > 0)
    expect(offered()).toEqual(['Vault root', 'Archive', 'Projects/2027'])
    ok(dir, 'type', 'arch')
    await until(offered, (options) => options.join() === 'Archive')
    await dismissPrompt()
  })

  it('moves into a folder typed new, making it', async () => {
    ok(dir, 'click', 'css=.sidebar [data-path="Projects/Plan.md"]', '--right')
    ok(dir, 'click', 'css=[role=menuitem] >> text=Move to…')
    await answerPrompt('Move “Plan” to', 'Archive/2026')
    await until(() => onDisk('Archive/2026/Plan.md'), (moved) => moved)
    expect(onDisk('Projects/Plan.md')).toBe(false)
  })
})

describe('6. every side panel', () => {
  const panels: [string, string][] = [
    ['show-links', 'backlinks'],
    ['show-relations', 'relations'],
    ['show-comments', 'comments'],
    ['show-local-graph', 'localgraph'],
    ['show-versions', 'history']
  ]
  it.each(panels)('opens from the palette: %s', async (command, panel) => {
    ok(dir, 'run', command)
    await until(() => [state<string>('sidePanel'), state<boolean>('panelOpen')], ([shown, open]) => shown === panel && open === true)
  })
})

describe('4. the side panel', () => {
  it('is open on the same panel after a relaunch', async () => {
    ok(dir, 'run', 'show-comments')
    await until(() => state<string>('sidePanel'), (panel) => panel === 'comments')
    ctl(dir, 'quit')
    ok(dir, 'launch', '--vault', vault, '--no-build')
    await until(() => [state<string>('sidePanel'), state<boolean>('panelOpen')], ([panel, open]) => panel === 'comments' && open === true)
  })

  it('stays closed after a relaunch when it was closed', async () => {
    ok(dir, 'run', 'toggle-panel')
    await until(() => state<boolean>('panelOpen'), (open) => !open)
    ctl(dir, 'quit')
    ok(dir, 'launch', '--vault', vault, '--no-build')
    await until(() => state<boolean>('ready'), (ready) => ready)
    expect(state<boolean>('panelOpen')).toBe(false)
  })
})

describe('5. a vault that can’t be opened', () => {
  const broken = newSession()
  const welcomeText = (): string => ok(broken.dir, 'eval', "document.querySelector('.welcome')?.innerText ?? ''").value as string

  afterAll(() => {
    ctl(broken.dir, 'quit')
    if (fs.existsSync(broken.vault)) fs.chmodSync(broken.vault, 0o755)
  })

  it('says a missing vault is gone, and does not make an empty one in its place', async () => {
    fs.rmSync(broken.vault, { recursive: true, force: true })
    ok(broken.dir, 'launch', '--vault', broken.vault, '--as-is')
    await until(welcomeText, (text) => text.includes('is gone'), 30_000)
    expect(fs.existsSync(broken.vault)).toBe(false)
  }, 120_000)

  it('says a vault it may not read can’t be read, and opens it on Try again once it can', async () => {
    ctl(broken.dir, 'quit')
    writeVault(broken.vault, { 'Kept.md': '# Kept\n' })
    fs.chmodSync(broken.vault, 0o000)
    ok(broken.dir, 'launch', '--vault', broken.vault, '--as-is', '--no-build')
    await until(welcomeText, (text) => text.includes('isn’t allowed to read'), 30_000)
    fs.chmodSync(broken.vault, 0o755)
    ok(broken.dir, 'click', 'css=.welcome >> text=Try again')
    await until(() => ok(broken.dir, 'state', 'notes').notes as { relPath: string }[], (notes) => notes.some((n) => n.relPath === 'Kept.md'))
  }, 120_000)

  it('opens another vault from Choose another vault', async () => {
    ctl(broken.dir, 'quit')
    fs.chmodSync(broken.vault, 0o000)
    ok(broken.dir, 'launch', '--vault', broken.vault, '--as-is', '--no-build')
    await until(welcomeText, (text) => text.includes('Choose another vault'), 30_000)
    const other = path.join(broken.dir, 'other-vault')
    writeVault(other, { 'Elsewhere.md': '# Elsewhere\n' })
    ok(broken.dir, 'dialogs', '--answer', JSON.stringify(other))
    ok(broken.dir, 'click', 'css=.welcome >> text=Choose another vault')
    await until(() => ok(broken.dir, 'state', 'notes').notes as { relPath: string }[], (notes) => notes.some((n) => n.relPath === 'Elsewhere.md'))
  }, 120_000)

  it('is said when a recent vault is opened that has gone, rather than made again', async () => {
    const gone = path.join(broken.dir, 'gone-vault')
    const result = ok(broken.dir, 'eval', `await window.stone.vault.open(${JSON.stringify(gone)}).then(() => 'opened', (e) => e.message)`)
    expect(result.value).toMatch(/is gone/)
    expect(fs.existsSync(gone)).toBe(false)
  })
})
