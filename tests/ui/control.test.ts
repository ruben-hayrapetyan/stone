import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, KEYS } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const read = (rel: string): string => {
  try {
    return fs.readFileSync(path.join(vault, rel), 'utf8')
  } catch {
    return ''
  }
}

describe('a launched app', () => {
  it('opens the vault it was given, with settings of its own', () => {
    const status = ok(dir, 'status')
    expect(status.vault).toBe(fs.realpathSync(vault))
    expect(status.userData).toBe(path.join(dir, 'user-data'))
  })

  it('lists the vault in its snapshot', () => {
    const { text } = ok(dir, 'snapshot')
    expect(text).toContain('"Welcome"')
    expect(text).toContain('"Projects"')
    expect(text).toMatch(/\[e\d+\]/)
  })
})

describe('acting like a user', () => {
  it('opens a note when its name is clicked', () => {
    ok(dir, 'click', 'css=.sidebar__list >> text=Welcome')
    expect(ok(dir, 'state').activeRelPath).toBe('Welcome.md')
  })

  it('types into the editor, and the text reaches the file', async () => {
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', '\nTyped by stone-ctl.')
    const content = await until(() => read('Welcome.md'), (c) => c.includes('Typed by stone-ctl.'))
    expect(content).toContain('Typed by stone-ctl.')
  })

  it('opens and closes the palette from the keyboard', () => {
    ok(dir, 'press', 'Mod+K')
    expect(ok(dir, 'state').paletteOpen).toBe(true)
    ok(dir, 'press', 'Escape')
    expect(ok(dir, 'state').paletteOpen).toBe(false)
  })

  it('moves a note into a folder by dragging it there', async () => {
    ok(dir, 'drag', 'css=.sidebar__list >> text=Welcome', 'css=.sidebar__list >> text=Archive')
    const moved = await until(() => fs.existsSync(path.join(vault, 'Archive/Welcome.md')), Boolean)
    expect(moved).toBe(true)
    expect(fs.existsSync(path.join(vault, 'Welcome.md'))).toBe(false)
  })

  it('refuses an ambiguous target and lists what it could mean', () => {
    const result = ctl(dir, 'click', 'has=e')
    expect(result.code).toBe(1)
    expect(result.json.error).toMatch(/matches \d+ elements/)
  })

  it('refuses a target that is not on screen, with exit code 1', () => {
    const result = ctl(dir, 'click', 'text=Nothing called this')
    expect(result.code).toBe(1)
    expect(result.json.error).toMatch(/No element/)
  })
})

describe('pressing keys as a keyboard does', () => {
  const recorded = (): string[] => ok(dir, 'eval', 'window.__keys.splice(0)').value

  it('sends each modifier down before the key and up after it, and holds them on request until released', () => {
    ok(dir, 'press', 'Escape')
    ok(dir, 'eval', `window.__keys = []
      for (const type of ['keydown', 'keyup']) window.addEventListener(type, (e) => {
        window.__keys.push(type + ' ' + e.key + (e.shiftKey ? ' shift' : '') + (e.altKey ? ' alt' : ''))
      }, true)`)
    ok(dir, 'press', 'Shift+Alt+F8')
    expect(recorded()).toEqual([
      'keydown Alt alt', 'keydown Shift shift alt', 'keydown F8 shift alt', 'keyup F8 shift alt', 'keyup Shift alt', 'keyup Alt'
    ])
    ok(dir, 'press', 'Shift+F8', '--hold')
    ok(dir, 'press', 'F8')
    ok(dir, 'release')
    expect(recorded()).toEqual([
      'keydown Shift shift', 'keydown F8 shift', 'keyup F8 shift', 'keydown F8 shift', 'keyup F8 shift', 'keyup Shift'
    ])
    ok(dir, 'release')
    expect(recorded()).toEqual([])
  })
})

describe('acting through the app', () => {
  it('lists the command registry and runs a command from it', () => {
    const { commands } = ok(dir, 'commands')
    expect(commands.map((c: { id: string }) => c.id)).toContain('toggle-sidebar')
    const before = ok(dir, 'state').sidebarOpen
    ok(dir, 'run', 'toggle-sidebar')
    expect(ok(dir, 'state').sidebarOpen).toBe(!before)
    ok(dir, 'run', 'toggle-sidebar')
  })

  it('calls a store action with JSON arguments', async () => {
    ok(dir, 'call', 'createNote', '"Made by call"', '"Projects"')
    const made = await until(() => fs.existsSync(path.join(vault, 'Projects/Made by call.md')), Boolean)
    expect(made).toBe(true)
  })

  it('reports the toasts an action raised', () => {
    const result = ok(dir, 'call', 'toast', '"Hello from the test"')
    expect(result.events.toasts.map((t: { message: string }) => t.message)).toContain('Hello from the test')
  })
})

describe('native parts of the app', () => {
  it('logs a native dialog instead of showing it', () => {
    const result = ok(dir, 'run', 'open-folder')
    expect(result.events.dialogs[0]).toMatchObject({ kind: 'showOpenDialog', answered: false })
    expect(ok(dir, 'dialogs').dialogs.length).toBeGreaterThan(0)
  })

  it('takes a screenshot as a real PNG', () => {
    const file = path.join(dir, 'shot.png')
    ok(dir, 'shot', file)
    const bytes = fs.readFileSync(file)
    expect(bytes.subarray(1, 4).toString()).toBe('PNG')
    expect(bytes.length).toBeGreaterThan(10_000)
  })
})

describe('quitting', () => {
  it('stops the app and leaves nothing running', async () => {
    const { pid } = ok(dir, 'status')
    ok(dir, 'quit')
    const alive = (): boolean => {
      try {
        process.kill(pid, 0)
        return true
      } catch {
        return false
      }
    }
    expect(await until(alive, (a) => !a, 10_000)).toBe(false)
    expect(ctl(dir, 'status').code).toBe(2)
  })
})
