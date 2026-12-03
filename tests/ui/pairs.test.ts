/**
 * Brackets and quotes typed in the real app, as VS Code types them
 * (PROGRESS.md decision 92). Each row puts the caret or a selection in a note
 * without typing, then presses real keys and reads what the editor ends with:
 * `|` is the caret and ⟦ ⟧ a selection.
 */
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { addNotes as addNotesTo, ctl, newSession, ok, until } from './ctl'

const { dir, vault } = newSession()

beforeAll(async () => {
  ok(dir, 'launch', '--vault', vault)
  await addNotesTo(dir, vault, { 'Pairs.md': 'start\n' })
  ok(dir, 'call', 'openNote', JSON.stringify('Pairs.md'), JSON.stringify({ keep: true }))
  await until(() => ok(dir, 'doc').relPath as string, (rel) => rel === 'Pairs.md')
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

const FENCES: Record<string, [string, string]> = {
  prose: ['', ''],
  python: ['```python\n', '\n```'],
  js: ['```js\n', '\n```'],
  bash: ['```bash\n', '\n```']
}

/** Puts `marked` in the note, inside a block of `where`'s language, with its caret or selection. */
function place(where: string, marked: string): void {
  const [pre, post] = FENCES[where]
  const plain = marked.replace(/[|⟦⟧]/g, '')
  const caret = marked.indexOf('|')
  const anchor = caret >= 0 ? caret : marked.indexOf('⟦')
  const head = caret >= 0 ? caret : marked.indexOf('⟧') - 1
  ok(dir, 'select', String(anchor + pre.length), String(head + pre.length), '--text', pre + plain + post)
}

function shown(where: string): string {
  const [pre, post] = FENCES[where]
  const doc = ok(dir, 'doc') as { content: string; ranges: { from: number; to: number }[] }
  let text = doc.content
  const marks: [number, string][] = []
  for (const r of doc.ranges) {
    if (r.from === r.to) marks.push([r.from, '|'])
    else marks.push([r.from, '⟦'], [r.to, '⟧'])
  }
  for (const [at, mark] of marks.sort((a, b) => b[0] - a[0])) text = text.slice(0, at) + mark + text.slice(at)
  return text.slice(pre.length, text.length - post.length)
}

/** A key is typed, unless it is `press:` a chord or `run:` a command. */
function press(keys: string[]): void {
  for (const key of keys) {
    if (key.startsWith('press:')) ok(dir, 'press', key.slice(6))
    else if (key.startsWith('run:')) ok(dir, 'run', key.slice(4))
    else ok(dir, 'type', key)
  }
}

type Row = [where: string, before: string, keys: string | string[], after: string]

async function check(rows: Row[]): Promise<void> {
  const wrong: string[] = []
  for (const [where, before, keys, after] of rows) {
    place(where, before)
    press(Array.isArray(keys) ? keys : [keys])
    let got = ''
    try {
      await until(() => (got = shown(where)), (text) => text === after, 3000)
    } catch {
      wrong.push(`${where} ${JSON.stringify(before)} + ${JSON.stringify(keys)}: wanted ${JSON.stringify(after)}, got ${JSON.stringify(got)}`)
    }
  }
  expect(wrong).toEqual([])
}

describe('brackets and quotes in prose', () => {
  it('closes brackets but not quotes, and closes before punctuation', async () => {
    await check([
      ['prose', 'a |', '(', 'a (|)'],
      ['prose', 'a |', '[[', 'a [[|]]'],
      ['prose', 'a |', '"', 'a "|'],
      ['prose', 'a |', "'", "a '|"],
      ['prose', 'see |.', '(', 'see (|).']
    ])
  })

  it('wraps a selection in Markdown’s marks, so ** makes it bold, and in quotes and brackets', async () => {
    await check([
      ['prose', '⟦word⟧', '**', '**⟦word⟧**'],
      ['prose', '⟦word⟧', '_', '_⟦word⟧_'],
      ['prose', '⟦word⟧', '`', '`⟦word⟧`'],
      ['prose', '⟦word⟧', '~~', '~~⟦word⟧~~'],
      ['prose', '⟦x⟧', '$', '$⟦x⟧$'],
      ['prose', '⟦two words⟧', '"', '"⟦two words⟧"'],
      ['prose', '⟦note⟧', '(', '(⟦note⟧)'],
      ['prose', '⟦word⟧', 'x', 'x|']
    ])
  })

  it('goes to the closing bracket from inside a pair with Shift+Mod+\\', async () => {
    await check([['prose', '(a |b)', 'press:Shift+Mod+\\', '(a b|)']])
  })
})

describe('brackets and quotes in code blocks', () => {
  it('closes what the language closes, where it closes it', async () => {
    await check([
      ['python', 'x = |', '(', 'x = (|)'],
      ['python', 'x = |.y', '(', 'x = (|).y'],
      ['python', '# a |', "'", "# a '|"],
      ['python', '# a |', '"', '# a "|"'],
      ['python', 's = "a |"', "'", 's = "a \'|"'],
      ['python', 'x = |', '"""', 'x = """|"""'],
      ['python', 'f|', '(a)', 'f(a)|'],
      ['js', 'x = |', '`', 'x = `|`'],
      ['js', '// a |', "'", "// a '|"],
      ['bash', 'echo |', '`', 'echo `|`']
    ])
  })

  it('wraps a selection', async () => {
    await check([
      ['python', '⟦hello⟧', '`', '`⟦hello⟧`'],
      ['python', '⟦a + b⟧', '(', '(⟦a + b⟧)'],
      ['js', 'x = ⟦T⟧', '<', 'x = <⟦T⟧>']
    ])
  })

  it('deletes both halves of a pair it closed with one Backspace, and only the opener of one typed by hand', async () => {
    await check([
      ['python', 'x = |', ['(', 'press:Backspace'], 'x = |'],
      ['js', 'x = |', ['`', 'press:Backspace'], 'x = |'],
      ['python', 'f(|)', 'press:Backspace', 'f|)']
    ])
  })

  it('opens a new line between brackets with Enter, indented', async () => {
    await check([
      ['python', 'def f():|', 'press:Enter', 'def f():\n    |'],
      ['python', 'x = {|}', 'press:Enter', 'x = {\n    |\n}']
    ])
  })

  it('goes to a bracket, past one in a string, and selects to the pair around the caret', async () => {
    await check([
      ['js', 'f("(", |x)', 'press:Shift+Mod+\\', 'f("(", x|)'],
      ['js', 'f(a, bc|)', 'press:Shift+Mod+\\', 'f|(a, bc)'],
      ['js', 'f(a, b|c)', 'run:select-to-bracket', 'f⟦(a, bc)⟧']
    ])
  })
})

describe('brackets and quotes in a code file', () => {
  it('follow the file’s language', async () => {
    fs.writeFileSync(path.join(vault, 'pairs.py'), '# a \nx = \n')
    ok(dir, 'call', 'openDocument', JSON.stringify(path.join(vault, 'pairs.py')))
    const text = (): string => ok(dir, 'eval', "document.querySelector('.panes__pane[data-active=\"true\"] .text-file .cm-content')?.innerText ?? ''").value as string
    await until(text, (t) => t.includes('x ='))
    ok(dir, 'click', 'css=.panes__pane[data-active="true"] .text-file .cm-line >> text=# a')
    ok(dir, 'press', 'End')
    ok(dir, 'type', "'")
    ok(dir, 'press', 'ArrowDown')
    ok(dir, 'press', 'End')
    ok(dir, 'type', '(')
    await until(text, (t) => t.split('\n').slice(0, 2).join('|') === "# a '|x = ()")
  })
})
