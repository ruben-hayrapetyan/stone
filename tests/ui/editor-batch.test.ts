/**
 * The editor batch, driven against the real app. The numbers match the batch's
 * list in PROGRESS.md; the audit's own numbers are in docs/audit/2026-11-30/editor.md.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until, KEYS } from './ctl'

const { dir, vault } = newSession()

beforeAll(() => {
  ok(dir, 'launch', '--vault', vault, '--settings', JSON.stringify({ codeRunConfirmed: true }))
}, 120_000)

afterAll(() => {
  fs.chmodSync(path.join(vault, 'Locked'), 0o755)
  ctl(dir, 'quit')
})

interface Doc {
  relPath: string
  content: string
  dirty: boolean
  selection: { from: number; to: number; line: number } | null
  ranges: { from: number; to: number }[]
}

const addNotes = (files: Record<string, string>): Promise<void> => addNotesTo(dir, vault, files)
const evalIn = <T>(js: string): T => ok(dir, 'eval', js).value as T
const doc = (): Doc => ok(dir, 'doc') as Doc
const press = (...chords: string[]): void => {
  for (const chord of chords) ok(dir, 'press', chord)
}
const lines = (): string[] => doc().content.split('\n')
const selected = (): string[] => {
  const { content, ranges } = doc()
  return ranges.map((r) => content.slice(r.from, r.to))
}
/** Click on words in the open note's text, never in the tree or a tab. */
const clickText = (words: string, ...flags: string[]): void => {
  ok(dir, 'click', `css=.cm-content >> has=${words}`, ...flags)
}
const focusInEditor = (): boolean => evalIn("Boolean(document.activeElement?.closest('.cm-editor'))")

async function open(relPath: string, files: Record<string, string>): Promise<void> {
  await addNotes(files)
  ok(dir, 'press', 'Escape')
  ok(dir, 'call', 'openNote', JSON.stringify(relPath), '{"keep":true}')
  await until(() => doc(), (d) => d.relPath === relPath && d.content !== null)
  await until(() => evalIn<boolean>("Boolean(document.querySelector('.cm-content .cm-line'))"), (shown) => shown)
}

describe('1. Escape no longer arms a Tab that leaves the editor much later', () => {
  it('indents with a Tab pressed after other keys that followed Escape, and keeps the typing', async () => {
    await open('Ed/Trap.md', { 'Ed/Trap.md': 'alpha beta gamma\ndelta eps\n' })
    clickText('delta eps')
    press('End', 'Escape')
    ok(dir, 'type', ' typed after escape')
    press('ArrowLeft', 'ArrowLeft', 'ArrowLeft', 'Tab')
    expect(focusInEditor()).toBe(true)
    ok(dir, 'type', 'Q')
    await until(() => doc().content, (text) => text.includes('Q'))
  })

  it('still lets the Tab straight after Escape move focus out, so the editor is no keyboard trap', async () => {
    await open('Ed/Trap.md', {})
    clickText('alpha beta')
    press('Escape', 'Tab')
    expect(focusInEditor()).toBe(false)
  })
})

describe('2. a code block shows everything it printed, every run', () => {
  const runText = (index: number): string =>
    evalIn(`[...document.querySelectorAll('.cm-run')][${index}]?.innerText ?? ''`)
  const runCount = (index: number): number => Number(/\[(\d+)\]/.exec(runText(index))?.[1] ?? 0)
  const runBlock = async (index: number): Promise<string> => {
    const before = runCount(index)
    evalIn(`[...document.querySelectorAll('.cm-run')][${index}].querySelector('button').click(); true`)
    await until(() => runCount(index), (count) => count > before)
    // Output that is coming arrives within moments of the status line; give it that long.
    await new Promise((r) => setTimeout(r, 600))
    return runText(index)
  }

  it('shows a Python traceback in full on every run, not its first line or nothing', async () => {
    await open('Ed/Run.md', {
      'Ed/Run.md': 'Run these.\n\n```python\nprint("hello world")\npa\n```\n\n```js\nconsole.log(2 + 3)\n```\n'
    })
    await until(() => evalIn<number>("document.querySelectorAll('.cm-run').length"), (n) => n === 2)
    for (let run = 0; run < 5; run++) {
      const text = await runBlock(0)
      expect(text).toContain('hello world')
      expect(text).toContain("NameError: name 'pa' is not defined")
    }
  })

  it('shows what a JavaScript block logged on every run', async () => {
    for (let run = 0; run < 5; run++) {
      const text = await runBlock(1)
      expect(text.split('\n')).toContain('5')
    }
  })
})

describe('3. multiple cursors, as in VS Code', () => {
  const MULTI = 'foo bar foo baz foo\nalpha beta gamma\ndelta eps\nzeta eta theta\n'

  it('adds the next match to the selection with Mod+D, one at a time', async () => {
    await open('Ed/Multi.md', { 'Ed/Multi.md': MULTI })
    clickText('foo bar foo')
    press('Home', 'Mod+d')
    expect(selected()).toEqual(['foo'])
    press('Mod+d', 'Mod+d')
    expect(selected()).toEqual(['foo', 'foo', 'foo'])
  })

  it('types into every selection at once', async () => {
    ok(dir, 'type', 'X')
    await until(() => lines()[0], (line) => line === 'X bar X baz X')
  })

  it('selects every match with Mod+Shift+L', async () => {
    await open('Ed/Multi2.md', { 'Ed/Multi2.md': MULTI })
    clickText('foo bar foo')
    press('Home', 'Mod+d', 'Mod+Shift+l')
    expect(selected()).toEqual(['foo', 'foo', 'foo'])
  })

  it('adds a cursor where Alt is held down on a click', async () => {
    await open('Ed/Multi3.md', { 'Ed/Multi3.md': MULTI })
    clickText('alpha beta')
    clickText('delta eps', '--mods', 'Alt')
    expect(doc().ranges).toHaveLength(2)
  })

  it('adds a cursor on the line below with Mod+Alt+ArrowDown', async () => {
    clickText('alpha beta')
    press('Mod+Alt+ArrowDown')
    const { content, ranges } = doc()
    expect(ranges).toHaveLength(2)
    const lineOf = (pos: number): number => content.slice(0, pos).split('\n').length
    expect(lineOf(ranges[1].from) - lineOf(ranges[0].from)).toBe(1)
  })

  it('makes a column selection with Shift+Alt and a drag', async () => {
    ok(dir, 'drag', 'css=.cm-content >> has=alpha beta', 'css=.cm-content >> has=zeta eta', '--mods', 'Shift,Alt')
    expect(doc().ranges.length).toBeGreaterThanOrEqual(3)
  })

  it('makes every selection bold with Mod+B', async () => {
    await open('Ed/Multi4.md', { 'Ed/Multi4.md': MULTI })
    clickText('foo bar foo')
    press('Home', 'Mod+d', 'Mod+d', 'Mod+b')
    await until(() => lines()[0], (line) => line === '**foo** bar **foo** baz foo')
  })

  it('highlights the other matches of the selected word', async () => {
    clickText('zeta eta')
    press('Home', 'Mod+d')
    expect(selected()).toEqual(['zeta'])
    ok(dir, 'press', 'End')
    ok(dir, 'type', ' zeta')
    press('Home', 'Mod+d')
    await until(() => evalIn<number>("document.querySelectorAll('.cm-content .cm-selectionMatch').length"), (n) => n === 1)
  })
})

describe('4. a failed save says so, names the note, and saves once it can', () => {
  const status = (): string => evalIn("document.querySelector('.note__status')?.innerText ?? ''")
  const onDisk = (): string => fs.readFileSync(path.join(vault, 'Locked/Save.md'), 'utf8')

  it('reads Not saved with a way to retry, in a toast that names the note rather than a temporary file', async () => {
    await open('Locked/Save.md', { 'Locked/Save.md': 'Saved text.\n' })
    clickText('Saved text')
    fs.chmodSync(path.join(vault, 'Locked'), 0o555)
    press('End')
    ok(dir, 'type', ' More words.')
    await until(() => status(), (text) => text.includes('Not saved'), 8000)
    expect(evalIn<boolean>("Boolean(document.querySelector('.note__status button[aria-label=\"Retry saving\"]'))")).toBe(true)
    const said = (ok(dir, 'state', 'toasts').toasts as { message: string; tone: string }[])
      .filter((t) => t.tone === 'error')
      .map((t) => t.message)
      .join(' ')
    expect(said).toContain('Couldn’t save “Save”')
    expect(said).not.toMatch(/\.tmp|\.stone-/)
  })

  it('saves by itself once the folder can be written again', async () => {
    fs.chmodSync(path.join(vault, 'Locked'), 0o755)
    await until(() => onDisk(), (text) => text.includes('More words.'), 15_000)
    await until(() => status(), (text) => text.includes('Saved') && !text.includes('Not saved'))
    expect(doc().dirty).toBe(false)
  })
})

describe('5. one key, one action', () => {
  const panes = (): number => (ok(dir, 'state') as { panes: unknown[] }).panes.length
  const CODE = 'Prose line.\n\n```python\nx = 1\ny = 2\n```\n\nalpha beta\n    indented line\nlast line\n'

  it('adds a line below on Mod+Enter in a code block, rather than turning the code into a task', async () => {
    await open('Ed/Keys.md', { 'Ed/Keys.md': CODE })
    clickText('x = 1')
    press('Mod+Enter')
    await until(() => lines(), (l) => l.length === CODE.split('\n').length + 1)
    expect(lines()[3]).toBe('x = 1')
    expect(doc().content).not.toContain('- [ ]')
  })

  it('still makes a task of a line of prose with Mod+Enter', async () => {
    clickText('Prose line')
    press('Mod+Enter')
    await until(() => lines()[0], (line) => line.startsWith('- [ ] Prose line'))
  })

  it('inserts math with Mod+Shift+E in a note without splitting the editor too', async () => {
    const before = panes()
    clickText('last line')
    press('End', 'Mod+Shift+e')
    await until(() => doc().content, (text) => text.includes('$$'))
    await new Promise((r) => setTimeout(r, 300))
    expect(panes()).toBe(before)
  })

  it('still splits the editor with Mod+Shift+E outside the note', async () => {
    const before = panes()
    // The Welcome note's row in the tree, so the keyboard is outside the note.
    ok(dir, 'click', 'css=.sidebar__list >> text=Welcome')
    press('Mod+Shift+e')
    await until(() => panes(), (n) => n === before + 1)
    ok(dir, 'call', 'closePane', '1')
    await until(() => panes(), (n) => n === before)
  })

  it('outdents with Mod+[ in a note without going back to the previous note', async () => {
    await open('Ed/Keys.md', {})
    clickText('indented line')
    press('Mod+[')
    await until(() => lines(), (l) => l.includes('  indented line'))
    expect(doc().relPath).toBe('Ed/Keys.md')
  })

  it('goes back from inside a note with Ctrl+-, and forward with Ctrl+Shift+-, as VS Code does', async () => {
    await open('Ed/Back/First.md', { 'Ed/Back/First.md': 'first note\n', 'Ed/Back/Second.md': 'second note\n' })
    ok(dir, 'call', 'openNote', '"Ed/Back/Second.md"')
    await until(() => doc().relPath, (p) => p === 'Ed/Back/Second.md')
    clickText('second note')
    press(KEYS.back)
    await until(() => doc().relPath, (p) => p !== 'Ed/Back/Second.md')
    ok(dir, 'click', 'css=.cm-content')
    press(KEYS.forward)
    await until(() => doc().relPath, (p) => p === 'Ed/Back/Second.md')
  })

  it('selects the line with Mod+L, and the next one too when pressed again', async () => {
    await open('Ed/Keys.md', {})
    clickText('alpha beta')
    press('Mod+l')
    expect(selected()).toEqual(['alpha beta\n'])
    press('Mod+l')
    expect(selected()).toEqual(['alpha beta\n  indented line\n'])
  })

  it('deletes the line with Mod+Shift+K, and still offers Make link in the palette', async () => {
    clickText('last line')
    press('Mod+Shift+k')
    await until(() => doc().content, (text) => !text.includes('last line'))
    expect(doc().content).not.toContain('[]()')
    const { commands } = ok(dir, 'commands') as { commands: { id: string; label: string }[] }
    expect(commands.map((c) => c.label)).toContain('Make link')
  })
})

describe('6. link suggestions', () => {
  it('puts the caret after the closing brackets when a link is accepted', async () => {
    await open('Ed/Links.md', { 'Ed/Links.md': 'Links here.\n', 'Ed/Long note.md': 'long\n' })
    clickText('Links here')
    press('End', 'Enter')
    ok(dir, 'type', 'See [[Long no')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.cm-tooltip-autocomplete'))"), (shown) => shown)
    press('Enter')
    ok(dir, 'type', ' ok')
    await until(() => lines(), (l) => l.includes('See [[Long note]] ok'))
  })

  it('accepts the suggestion with Tab, without indenting the line', async () => {
    press('Enter')
    ok(dir, 'type', 'And [[Long no')
    await until(() => evalIn<boolean>("Boolean(document.querySelector('.cm-tooltip-autocomplete'))"), (shown) => shown)
    press('Tab')
    await until(() => lines(), (l) => l.includes('And [[Long note]]'))
  })
})

describe('7. a code block indents by its own width', () => {
  it('indents Python by four spaces, the width the block already uses', async () => {
    await open('Ed/Indent.md', {
      'Ed/Indent.md':
        'Prose.\n\n```python\ndef greet(name):\n    print(name)\n```\n\n```python\ndef fresh():\n```\n\n```js\nfunction f() {\n  return 1\n}\n```\n\n- one\n- two\n'
    })
    clickText('def greet')
    press('End', 'Enter')
    ok(dir, 'type', 'x = 1')
    await until(() => lines(), (l) => l.includes('    x = 1'))
  })

  it('indents a Python block with no indented lines yet by four spaces', async () => {
    clickText('def fresh')
    press('End', 'Enter')
    ok(dir, 'type', 'pass')
    await until(() => lines(), (l) => l.includes('    pass'))
  })

  it('keeps a two-space JavaScript block at two', async () => {
    clickText('function f')
    press('End', 'Enter')
    ok(dir, 'type', 'y()')
    await until(() => lines(), (l) => l.includes('  y()'))
  })

  it('still nests a list item by two spaces', async () => {
    clickText('two')
    press('End', 'Tab')
    await until(() => lines(), (l) => l.includes('  - two'))
  })
})

describe('8. line numbers in code blocks, and Go to line', () => {
  it('numbers each line of a code block from 1, as an error message counts them', async () => {
    await open('Ed/Numbers.md', { 'Ed/Numbers.md': 'Prose.\n\n```python\na = 1\nb = 2\nc = 3\n```\n\nAfter.\n' })
    await until(
      () => evalIn<string[]>("[...document.querySelectorAll('.cm-content .cm-line[data-code-line]')].map((l) => l.dataset.codeLine)"),
      (numbers) => numbers.join(',') === '1,2,3'
    )
  })

  it('goes to a line with Ctrl+G, which is quick open with : typed', async () => {
    clickText('Prose')
    press('Ctrl+g')
    await until(() => evalIn<string>("document.querySelector('[aria-label=\"Go to file\"] input')?.value ?? ''"), (typed) => typed === ':')
    ok(dir, 'type', '5')
    press('Enter')
    await until(() => doc().selection?.line, (line) => line === 5)
  })

  it('lists Go to line in the palette', () => {
    const { commands } = ok(dir, 'commands') as { commands: { id: string; label: string }[] }
    expect(commands.map((c) => c.label)).toContain('Go to line')
  })
})
