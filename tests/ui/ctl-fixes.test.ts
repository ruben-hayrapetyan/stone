/**
 * The stone-ctl problems the usability audit of 2026-11-30 ran into, each
 * driven against the real app. Several build a small piece of page in the
 * window (a clipped list, a sticky header, a wrapping link) and record which
 * element the input really reached.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { CLI, ctl, ctlText, newSession, ok, until, writeVault, KEYS, onMacIt } from './ctl'

const { dir, vault } = newSession()
writeVault(
  vault,
  Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`Note ${String(i + 1).padStart(2, '0')}.md`, `# Note ${String(i + 1).padStart(2, '0')}\n`]))
)

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault)
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

/** Put a piece of page into the window, recording every press and click it receives in `window.__hits`. */
function fixture(html: string, setup = ''): void {
  ok(
    dir,
    'eval',
    `(() => {
      document.getElementById('ctl-fixture')?.remove()
      const root = document.createElement('div')
      root.id = 'ctl-fixture'
      root.innerHTML = ${JSON.stringify(html)}
      document.body.append(root)
      window.__hits = []
      for (const type of ['click', 'auxclick', 'mousedown']) {
        root.addEventListener(type, (e) => {
          const hit = e.target.closest('[data-hit]')
          window.__hits.push({ type, hit: hit ? hit.dataset.hit : null, button: e.button, alt: e.altKey, detail: e.detail })
          if (type === 'click') e.preventDefault()
        }, true)
      }
      ${setup}
      return true
    })()`
  )
}

const hits = (): { type: string; hit: string | null; button: number; alt: boolean; detail: number }[] => ok(dir, 'eval', 'window.__hits').value

beforeEach(() => {
  ok(dir, 'eval', "document.getElementById('ctl-fixture')?.remove(); true")
})

describe('typing', () => {
  it('presses Enter for a typed backslash-n, as the help says', async () => {
    ok(dir, 'click', 'css=.sidebar__list >> text=Note 01')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', 'Line one\\nLine two')
    const content = await until(() => ok(dir, 'doc').content as string, (c) => c.includes('Line two'))
    expect(content).toContain('Line one\nLine two')
    expect(content).not.toContain('\\n')
  })
})

describe('clicking what a person would click', () => {
  const rows = Array.from({ length: 30 }, (_, i) => `<button data-hit="row-${i + 1}" style="display:block;height:30px;width:100%">Row ${i + 1}</button>`).join('')

  it('scrolls a row clipped by its own list into view before clicking it', () => {
    fixture(`<div id="list" style="position:fixed;top:0;left:400px;width:200px;height:200px;overflow:auto;background:#fff;z-index:9999">${rows}</div>`)
    // Row 20 sits at about y=600: inside the window, but far below the list's bottom edge.
    expect(ok(dir, 'snapshot', '--root', 'css=#list').text).toMatch(/"Row 20".*offscreen/)
    ok(dir, 'click', 'text=Row 20')
    expect(hits().filter((h) => h.type === 'click').map((h) => h.hit)).toEqual(['row-20'])
  })

  it('opens a note whose row is scrolled out of the sidebar', () => {
    ok(dir, 'click', 'css=.sidebar__list >> text=Note 80')
    expect(ok(dir, 'state').activeRelPath).toBe('Note 80.md')
  })

  it('clicks a row hidden under a sticky header instead of the header', () => {
    fixture(
      `<div id="list" style="position:fixed;top:0;left:400px;width:200px;height:300px;overflow:auto;background:#fff;z-index:9999">
        <div data-hit="header" style="position:sticky;top:0;height:60px;background:#eee;z-index:1">Header</div>${rows}</div>`,
      // Row 10 starts 330px down; scrolled by 320 it sits under the 60px header.
      "document.getElementById('list').scrollTop = 320"
    )
    ok(dir, 'click', 'text=Row 10')
    expect(hits().filter((h) => h.type === 'click').map((h) => h.hit)).toEqual(['row-10'])
  })

  it('clicks a link that wraps onto a second line, whose box is mostly empty', () => {
    fixture(
      `<p style="position:fixed;top:100px;left:400px;width:220px;font:16px/24px sans-serif;background:#fff;z-index:9999">
        Words before the link fill the line and <a href="#" data-hit="link">a link that wraps onto the next line</a></p>`
    )
    const box = ok(dir, 'eval', "(() => { const r = document.querySelector('#ctl-fixture a').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2] })()").value
    ok(dir, 'click', `${Math.round(box[0])},${Math.round(box[1])}`)
    expect(hits().filter((h) => h.hit === 'link')).toEqual([])
    ok(dir, 'click', 'css=#ctl-fixture a')
    expect(hits().filter((h) => h.type === 'click' && h.hit === 'link')).toHaveLength(1)
  })

  it('refuses to click an element something else covers, and names what covers it', () => {
    fixture(
      `<button data-hit="under" style="position:fixed;top:300px;left:400px;z-index:9998">Covered button</button>
       <div data-hit="overlay" aria-label="Overlay" style="position:fixed;inset:0;z-index:9999"></div>`
    )
    const result = ctl(dir, 'click', 'text=Covered button')
    expect(result.code).toBe(1)
    expect(result.json.error).toMatch(/covered by .*Overlay/)
    expect(hits()).toEqual([])
  })

  it('sends a middle click', () => {
    fixture('<button data-hit="mid" style="position:fixed;top:300px;left:400px;z-index:9999">Middle me</button>')
    ok(dir, 'click', 'text=Middle me', '--middle')
    expect(hits().find((h) => h.type === 'auxclick')).toMatchObject({ hit: 'mid', button: 1 })
  })

  it('sends a triple click, which selects a whole line in the editor', () => {
    ok(dir, 'click', 'css=.sidebar__list >> text=Note 02')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'press', KEYS.docEnd)
    ok(dir, 'type', '\nA whole line to select')
    ok(dir, 'click', 'css=.cm-content >> has=A whole line to select', '--count', '3')
    const doc = ok(dir, 'doc')
    expect(doc.content.slice(doc.selection.from, doc.selection.to).trim()).toBe('A whole line to select')
  })

  it('holds modifiers through a drag', () => {
    fixture('<div data-hit="handle" style="position:fixed;top:300px;left:400px;width:80px;height:40px;z-index:9999">Handle</div>')
    ok(dir, 'drag', 'text=Handle', '700,500', '--mods', 'Alt')
    expect(hits().find((h) => h.type === 'mousedown')).toMatchObject({ hit: 'handle', alt: true })
  })
})

describe('references', () => {
  it('keep pointing at the same element across snapshots', () => {
    const refOf = (text: string, name: string): string => new RegExp(`\\[(e\\d+)\\] \\w+ "${name}"`).exec(text)![1]
    const before = refOf(ok(dir, 'snapshot').text, 'Note 03')
    ok(dir, 'eval', "(() => { const b = document.createElement('button'); b.id = 'ctl-new'; b.textContent = 'Brand new'; document.body.prepend(b); return true })()")
    const after = ok(dir, 'snapshot').text
    ok(dir, 'eval', "document.getElementById('ctl-new').remove(); true")
    expect(refOf(after, 'Note 03')).toBe(before)
    const newRef = Number(refOf(after, 'Brand new').slice(1))
    const highestBefore = Math.max(...[...after.matchAll(/\[e(\d+)\]/g)].map((m) => Number(m[1])).filter((n) => n !== newRef))
    expect(newRef).toBeGreaterThan(highestBefore)
  })
})

describe('the menu bar', () => {
  it('lists and clicks items without the & mnemonic markers', () => {
    const { items } = ok(dir, 'menu')
    expect(items.every((item: { path: string }) => !item.path.includes('&'))).toBe(true)
    const toggle = items.find((item: { path: string }) => item.path.endsWith('> Toggle the sidebar')).path
    const before = ok(dir, 'state').sidebarOpen
    ok(dir, 'menu', toggle)
    expect(ok(dir, 'state').sidebarOpen).toBe(!before)
    ok(dir, 'menu', toggle)
  })
})

describe('menu items macOS handles itself', () => {
  it('select all in the editor, though the window is never the key window', () => {
    ok(dir, 'click', 'css=.sidebar__list >> text=Note 03')
    ok(dir, 'click', 'css=.cm-content')
    ok(dir, 'menu', 'Edit > Select All')
    const doc = ok(dir, 'doc')
    expect([doc.selection.from, doc.selection.to]).toEqual([0, doc.content.length])
  })

  onMacIt('refuse, rather than report ok, an item no one can press from here', () => {
    const about = ok(dir, 'menu').items.find((item: { path: string }) => item.path.endsWith('> About Stone')).path
    const result = ctl(dir, 'menu', about)
    expect(result.code).toBe(1)
    expect(result.json.error).toMatch(/role about/)
  })
})

describe('logs', () => {
  it('say what an error was, never a bare "Error"', () => {
    ok(dir, 'eval', "setTimeout(() => { throw 'oops' }); 1")
    const texts = ok(dir, 'logs').logs.map((entry: { text: string }) => entry.text)
    expect(texts).not.toContain('Error')
    expect(texts.some((t: string) => t.startsWith('Uncaught oops at'))).toBe(true)
  })
})

describe('eval', () => {
  it('lets each call declare its own names, as the DevTools console does', () => {
    expect(ok(dir, 'eval', 'const v = 41; v + 1').value).toBe(42)
    expect(ok(dir, 'eval', 'const v = 1; v').value).toBe(1)
  })

  // An expression that gave a promise answered `{}`: the console's way of
  // running code hands the promise back unawaited (decision 128).
  it('waits for a promise the code gives back, and answers with what it held', () => {
    expect(ok(dir, 'eval', 'new Promise((done) => setTimeout(() => done({ late: 42 }), 50))').value).toEqual({ late: 42 })
    expect(ok(dir, 'eval', '(async () => [1, 2])()').value).toEqual([1, 2])
  })

  it('reports a promise that fails as it reports code that throws, with the error it failed with', () => {
    const thrown = ctl(dir, 'eval', "throw new Error('it broke')")
    const rejected = ctl(dir, 'eval', "Promise.reject(new Error('it broke'))")
    expect(thrown.code).not.toBe(0)
    expect(rejected.code).toBe(thrown.code)
    expect(rejected.json.error).toContain('it broke')
  })

  it('still answers plain values, and nothing for undefined', () => {
    expect(ok(dir, 'eval', "'text'").value).toBe('text')
    expect(ok(dir, 'eval', 'undefined').value).toBeUndefined()
  })
})

describe('native right-click menus', () => {
  it('say where to look when the menu was part of the page', () => {
    expect(ctlText(dir, 'popup').stdout).toMatch(/stone-ctl snapshot/)
  })
})

describe('doc', () => {
  it('says no note is open, with exit code 1, rather than crashing', () => {
    const empty = newSession()
    fs.rmSync(empty.vault, { recursive: true })
    fs.mkdirSync(empty.vault)
    ok(empty.dir, 'launch', '--vault', empty.vault)
    try {
      const result = ctl(empty.dir, 'doc')
      expect(result.code).toBe(1)
      expect(result.json.error).toMatch(/No note is open/)
    } finally {
      ctl(empty.dir, 'quit')
    }
  }, 120_000)
})

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch {
    return false
  }
}

describe('a window that reloads or closes', () => {
  const session = newSession()
  const other = path.join(session.dir, 'other-vault')
  writeVault(other, { 'Elsewhere.md': '# Elsewhere\n' })

  beforeAll(() => {
    ok(session.dir, 'launch', '--vault', session.vault)
  }, 120_000)

  afterAll(() => {
    ctl(session.dir, 'quit')
  })

  it('reports a reload the command caused, not an error', () => {
    ok(session.dir, 'dialogs', '--answer', JSON.stringify(other))
    const result = ok(session.dir, 'run', 'open-folder')
    expect(result.events.window).toBe('reloaded')
    expect(ok(session.dir, 'status').vault).toBe(fs.realpathSync(other))
  })

  /** A vault this size is slow to open anywhere, so its reload comes after the wait for the page to settle. */
  const largeVault = (name: string): string => {
    const folder = path.join(session.dir, name)
    const words = 'Some words in a note. '.repeat(80)
    writeVault(folder, Object.fromEntries(Array.from({ length: 4000 }, (_, i) => [`Note ${i}.md`, `# Note ${i}\n\n${words}\n`])))
    return folder
  }
  const large = largeVault('large-vault')
  const slow = largeVault('slow-vault')

  // On a busy machine the vault switch outlasted the wait after the command, so its reload went unreported and
  // the next command ran in a page about to go (decision 133).
  it('reports a reload that comes after the wait for the page to settle', () => {
    ok(session.dir, 'dialogs', '--answer', JSON.stringify(large))
    const result = ok(session.dir, 'run', 'open-folder', '--settle', '0')
    expect(result.events.window).toBe('reloaded')
    expect(ok(session.dir, 'status').vault).toBe(fs.realpathSync(large))
  }, 60_000)

  // Input is answered once the page has handled it, and a switch it began went on reloading after stone-ctl had
  // said nothing happened (decision 135).
  it('reports the reload of a vault opened with a key press', () => {
    ok(session.dir, 'dialogs', '--answer', JSON.stringify(slow))
    const result = ok(session.dir, 'press', 'Mod+O', '--settle', '0')
    expect(result.events.window).toBe('reloaded')
    expect(ok(session.dir, 'status').vault).toBe(fs.realpathSync(slow))
  }, 60_000)

  it('reports the reload of a recent vault opened with a click', () => {
    ok(session.dir, 'run', 'open-recent-vault')
    const result = ok(session.dir, 'click', 'css=[aria-label="Open a recent vault"] .palette__row >> text=large-vault', '--settle', '0')
    expect(result.events.window).toBe('reloaded')
    // On debian the new page once had no vault yet when the next command came (decision 135).
    expect(ok(session.dir, 'status')).toMatchObject({ ready: true, vault: fs.realpathSync(large) })
  }, 60_000)

  onMacIt('reports a window the command closed, not an error', () => {
    const result = ok(session.dir, 'run', 'close-window')
    expect(result.events.window).toBe('closed')
  })

  onMacIt('closes the window from the menu bar', () => {
    ok(session.dir, 'launch', '--restart', '--vault', session.vault)
    const result = ok(session.dir, 'menu', 'File > Close Window')
    expect(result.events.window).toBe('closed')
  }, 120_000)

  onMacIt('answers status with no window open', () => {
    expect(ok(session.dir, 'status')).toMatchObject({ windows: 0, ready: false })
  })

  onMacIt('restarts an app that has no window', () => {
    const { pid } = ok(session.dir, 'status')
    expect(ok(session.dir, 'launch', '--restart', '--vault', session.vault).ready).toBe(true)
    expect(alive(pid)).toBe(false)
  }, 120_000)
})

describe('stopping for certain', () => {
  it('has the process gone by the time quit returns', () => {
    const session = newSession()
    ok(session.dir, 'launch', '--vault', session.vault)
    const { pid } = ok(session.dir, 'status')
    ok(session.dir, 'quit')
    expect(alive(pid)).toBe(false)
  }, 120_000)

  it('finds and stops a copy that lost its control file', () => {
    const session = newSession()
    ok(session.dir, 'launch', '--vault', session.vault)
    const { pid } = ok(session.dir, 'status')
    fs.rmSync(path.join(session.dir, 'control.json'))
    const status = ctl(session.dir, 'status')
    expect(status.code).toBe(2)
    expect(status.json.error).toContain(`pid ${pid}`)
    ok(session.dir, 'quit')
    expect(alive(pid)).toBe(false)
  }, 120_000)

  it('leaves nothing running when a launch gives up', () => {
    const session = newSession()
    const result = ctl(session.dir, 'launch', '--vault', session.vault, '--timeout', '0.5')
    expect(result.code).toBe(3)
    expect(result.json.error).toMatch(/did not become ready within 0.5s/)
    const lock = path.join(session.dir, 'user-data', 'SingletonLock')
    const owner = fs.existsSync(lock) || fs.lstatSync(lock, { throwIfNoEntry: false }) ? Number(/-(\d+)$/.exec(fs.readlinkSync(lock))?.[1]) : null
    if (owner) expect(alive(owner)).toBe(false)
    expect(ctl(session.dir, 'status').code).toBe(2)
  }, 120_000)
})

describe('an interrupted launch', () => {
  /** Resolves once the condition holds, checking every few milliseconds: readiness follows the lock closely. */
  async function soon(check: () => boolean, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs
    while (!check()) {
      if (Date.now() > deadline) throw new Error(`Not seen within ${timeoutMs} ms`)
      await new Promise((r) => setTimeout(r, 5))
    }
  }

  const SIGNAL_NUMBER = { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 } as const
  const alive = (pid: number): boolean => {
    try {
      process.kill(pid, 0)
      return true
    } catch {
      return false
    }
  }

  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
    it(`stops the app it started when stone-ctl gets ${signal}, so no copy is left running unseen`, async () => {
      const session = newSession()
      const launcher = spawn(process.execPath, [CLI, 'launch', '--no-build', '--vault', session.vault, '--json'], {
        env: { ...process.env, STONE_CTL_DIR: session.dir },
        stdio: ['ignore', 'ignore', 'pipe']
      })
      const exited = new Promise<number | null>((resolve) => launcher.on('exit', (code) => resolve(code)))
      let stderr = ''
      launcher.stderr.on('data', (chunk) => (stderr += chunk))
      try {
        await soon(() => /Started Stone \(pid \d+\)/.test(stderr) || launcher.exitCode !== null, 30_000)
        expect(stderr).toMatch(/waiting for it to be ready/)
        const pid = Number(/pid (\d+)/.exec(stderr)![1])
        expect(alive(pid)).toBe(true)
        launcher.kill(signal)
        expect(await exited).toBe(128 + SIGNAL_NUMBER[signal])
        expect(alive(pid)).toBe(false)
        const status = ctl(session.dir, 'status')
        expect(status.code).toBe(2)
        expect(status.json.error).toMatch(/Stone is not running/)
      } finally {
        ctl(session.dir, 'quit')
      }
    }, 90_000)
  }

  // On debian under load, SIGTERM and SIGINT arrived between stone-ctl saying it had started Stone and its
  // handlers being in place: stone-ctl died outright and left two copies running (decision 134).
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP'] as const) {
    it(`stops the app when ${signal} comes the moment the launch is announced`, async () => {
      const session = newSession()
      const signalOnStart = fileURLToPath(new URL('./signal-on-start.cjs', import.meta.url))
      const launcher = spawn(process.execPath, ['--require', signalOnStart, CLI, 'launch', '--no-build', '--vault', session.vault, '--json'], {
        env: { ...process.env, STONE_CTL_DIR: session.dir, STONE_TEST_SIGNAL: signal },
        stdio: ['ignore', 'ignore', 'pipe']
      })
      let stderr = ''
      launcher.stderr.on('data', (chunk) => (stderr += chunk))
      const code = await new Promise<number | null>((resolve) => launcher.on('close', (exitCode) => resolve(exitCode)))
      try {
        expect(code).toBe(128 + SIGNAL_NUMBER[signal])
        const pid = Number(/pid (\d+)/.exec(stderr)?.[1])
        expect(alive(pid)).toBe(false)
      } finally {
        ctl(session.dir, 'quit')
      }
    }, 90_000)
  }
})
