import fc from 'fast-check'
import { beforeAll, describe, expect, it } from 'vitest'
import { EditorSelection, EditorState, type Extension } from '@codemirror/state'
import { LanguageDescription, ensureSyntaxTree, syntaxTreeAvailable, type LanguageSupport } from '@codemirror/language'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { closeBrackets, insertBracket } from '@codemirror/autocomplete'
import { deleteCharBackward } from '@codemirror/commands'
import { deletePairBackward, goToBracket, pairContextAt, pairs, selectToBracket, typePairKey } from '../../src/renderer/src/editor/pairs'

const FENCES: Record<string, [string, string]> = {
  prose: ['', ''],
  python: ['```python\n', '\n```'],
  js: ['```js\n', '\n```'],
  // Past the stretch a new editor parses at once, about 3,000 characters, so the block is not parsed till asked for.
  'js-far': [`${'Words go here.\n\n'.repeat(300)}\`\`\`js\n`, '\n```'],
  bash: ['```bash\n', '\n```'],
  rust: ['```rust\n', '\n```'],
  java: ['```java\n', '\n```'],
  plain: ['```\n', '\n```']
}

let python: LanguageSupport

beforeAll(async () => {
  for (const name of ['python', 'javascript', 'bash', 'rust', 'java']) await LanguageDescription.matchLanguageName(languages, name)!.load()
  python = await LanguageDescription.matchLanguageName(languages, 'python')!.load()
})

/** Text with `|` for the caret, or ⟦ ⟧ around each selection, in a note or one kind of block. */
function stateOf(where: string, marked: string, extensions: Extension[] = []): EditorState {
  const [pre, post] = FENCES[where] ?? ['', '']
  const ranges: { anchor: number; head: number }[] = []
  let doc = ''
  for (let i = 0; i < marked.length; i++) {
    const ch = marked[i]
    if (ch === '|') ranges.push({ anchor: doc.length, head: doc.length })
    else if (ch === '⟦') ranges.push({ anchor: doc.length, head: -1 })
    else if (ch === '⟧') ranges[ranges.length - 1].head = doc.length
    else doc += ch
  }
  const base = where === 'file' ? extensions : [markdown({ base: markdownLanguage, codeLanguages: languages }), ...extensions]
  const state = EditorState.create({
    doc: pre + doc + post,
    selection: EditorSelection.create(ranges.map((r) => EditorSelection.range(r.anchor + pre.length, r.head + pre.length))),
    extensions: [...base, closeBrackets(), pairs(where === 'file' ? 'python' : undefined), EditorState.allowMultipleSelections.of(true)]
  })
  ensureSyntaxTree(state, state.doc.length, 5000)
  return state
}

function show(state: EditorState, where: string): string {
  const [pre, post] = FENCES[where] ?? ['', '']
  let text = state.doc.toString()
  const marks: [number, string][] = []
  for (const r of state.selection.ranges) {
    if (r.empty) marks.push([r.from, '|'])
    else marks.push([r.from, '⟦'], [r.to, '⟧'])
  }
  for (const [at, mark] of marks.sort((a, b) => b[0] - a[0])) text = text.slice(0, at) + mark + text.slice(at)
  return text.slice(pre.length, text.length - post.length)
}

/** Each key as the app takes it: Stone's pair rules, then CodeMirror's closing, then a plain insert. */
function typeKeys(state: EditorState, keys: string): EditorState {
  for (const key of keys) {
    ensureSyntaxTree(state, state.doc.length, 5000)
    const ours = typePairKey(state, key)
    const tr = ours ? state.update(ours) : (insertBracket(state, key) ?? state.update(state.replaceSelection(key), { userEvent: 'input.type' }))
    state = tr.state
  }
  return state
}

function backspace(state: EditorState): EditorState {
  const ours = deletePairBackward(state)
  if (ours) return state.update(ours).state
  let next = state
  deleteCharBackward({ state, dispatch: (tr) => (next = tr.state) })
  return next
}

const typed = (where: string, before: string, keys: string): string => show(typeKeys(stateOf(where, before), keys), where)

describe('typing an opener in prose', () => {
  it('closes brackets, and [[ for a link', () => {
    expect(typed('prose', 'a |', '(')).toBe('a (|)')
    expect(typed('prose', 'a |', '{')).toBe('a {|}')
    expect(typed('prose', 'a |', '[[')).toBe('a [[|]]')
  })

  it('leaves quotes and < open, which in prose are apostrophes and comparisons as often as not', () => {
    expect(typed('prose', 'a |', '"')).toBe('a "|')
    expect(typed('prose', 'a |', "'")).toBe("a '|")
    expect(typed('prose', 'a |', '<')).toBe('a <|')
    expect(typed('prose', 'rock |', "'n'")).toBe("rock 'n'|")
  })

  it('closes before . , = and ; as well as before a space, but not in front of a word', () => {
    expect(typed('prose', 'see |.', '(')).toBe('see (|).')
    expect(typed('prose', 'see |, then', '[')).toBe('see [|], then')
    expect(typed('prose', 'see |word', '(')).toBe('see (|word')
  })
})

describe('typing over a selection in prose', () => {
  it('wraps it in Markdown’s marks and keeps it selected, so ** makes it bold', () => {
    expect(typed('prose', '⟦word⟧', '*')).toBe('*⟦word⟧*')
    expect(typed('prose', '⟦word⟧', '**')).toBe('**⟦word⟧**')
    expect(typed('prose', '⟦word⟧', '_')).toBe('_⟦word⟧_')
    expect(typed('prose', '⟦word⟧', '`')).toBe('`⟦word⟧`')
    expect(typed('prose', '⟦word⟧', '~~')).toBe('~~⟦word⟧~~')
    expect(typed('prose', '⟦x^2⟧', '$')).toBe('$⟦x^2⟧$')
  })

  it('wraps it in brackets, quotes and angle brackets too', () => {
    expect(typed('prose', '⟦two words⟧', '"')).toBe('"⟦two words⟧"')
    expect(typed('prose', '⟦it⟧', "'")).toBe("'⟦it⟧'")
    expect(typed('prose', '⟦note⟧', '(')).toBe('(⟦note⟧)')
    expect(typed('prose', '⟦https://x.org⟧', '<')).toBe('<⟦https://x.org⟧>')
  })

  it('wraps every selection when there are several', () => {
    expect(typed('prose', '⟦a⟧ and ⟦b⟧', '*')).toBe('*⟦a⟧* and *⟦b⟧*')
  })

  it('replaces it as usual with any other key', () => {
    expect(typed('prose', '⟦word⟧', 'x')).toBe('x|')
    expect(typed('prose', '⟦word⟧', '#')).toBe('#|')
  })
})

describe('typing an opener in a code block', () => {
  it('closes brackets and quotes, and backticks in JavaScript and shells but not Python', () => {
    expect(typed('python', 'x = |', '(')).toBe('x = (|)')
    expect(typed('python', 'x = |', '"')).toBe('x = "|"')
    expect(typed('python', 'x = |', "'")).toBe("x = '|'")
    expect(typed('python', 'x = |', '`')).toBe('x = `|')
    expect(typed('js', 'x = |', '`')).toBe('x = `|`')
    expect(typed('bash', 'echo |', '`')).toBe('echo `|`')
    expect(typed('java', 'char c = |', "'")).toBe("char c = '|'")
  })

  it('closes before . , = as VS Code does, and not in front of a word', () => {
    expect(typed('python', 'x = |.y', '(')).toBe('x = (|).y')
    expect(typed('js', 'x = |,', '[')).toBe('x = [|],')
    expect(typed('js', 'f(|`a`)', '(')).toBe('f((|)`a`)')
    expect(typed('python', 'x = |abc', '(')).toBe('x = (|abc')
  })

  it('leaves a single quote or a backtick open in a comment, but closes a double quote and brackets there', () => {
    expect(typed('python', '# a |', "'")).toBe("# a '|")
    expect(typed('js', '// a |', "'")).toBe("// a '|")
    expect(typed('js', '// a |', '`')).toBe('// a `|')
    expect(typed('python', '# a |', '"')).toBe('# a "|"')
    expect(typed('python', '# a |', '(')).toBe('# a (|)')
  })

  it('leaves a quote open inside a string', () => {
    expect(typed('python', 's = "a |"', "'")).toBe('s = "a \'|"')
    expect(typed('js', "s = 'a |'", '"')).toBe("s = 'a \"|'")
  })

  it('reads the code far down a long note, before the editor has parsed that far (decision 365)', () => {
    expect(typed('js-far', 's = |', '"')).toBe('s = "|"')
    expect(typed('js-far', "s = 'a |'", '"')).toBe("s = 'a \"|'")
  })

  it('closes a shell’s quotes in a comment, which VS Code allows there', () => {
    expect(typed('bash', '# it |', "'")).toBe("# it '|'")
  })

  it('leaves Rust’s single quote open, for lifetimes', () => {
    expect(typed('rust', 'fn f<|', "'")).toBe("fn f<'|")
  })

  it('keeps Python’s triple quotes and f-strings', () => {
    expect(typed('python', 'x = |', '"""')).toBe('x = """|"""')
    expect(typed('python', 'x = f|', '"')).toBe('x = f"|"')
  })

  it('treats a block with no language as text, closing no quotes', () => {
    expect(typed('plain', 'a |', '"')).toBe('a "|')
    expect(typed('plain', 'a |', '(')).toBe('a (|)')
  })

  it('types over a closer it put in, and only that one', () => {
    expect(typed('python', 'f|', '(a)')).toBe('f(a)|')
    expect(typed('js', 'x = [1, 2|]', ']')).toBe('x = [1, 2]|]')
  })
})

describe('typing over a selection in a code block', () => {
  it('wraps it in brackets, quotes and backticks, and replaces it with anything else', () => {
    expect(typed('python', '⟦a + b⟧', '(')).toBe('(⟦a + b⟧)')
    expect(typed('python', '⟦hello⟧', "'")).toBe("'⟦hello⟧'")
    expect(typed('python', '⟦hello⟧', '`')).toBe('`⟦hello⟧`')
    expect(typed('js', 'x = ⟦T⟧', '<')).toBe('x = <⟦T⟧>')
    expect(typed('python', '⟦hello⟧', '*')).toBe('*|')
  })
})

describe('Backspace between a pair', () => {
  it('deletes both when the closer was put in by typing the opener', () => {
    expect(show(backspace(typeKeys(stateOf('python', 'x = |'), '(')), 'python')).toBe('x = |')
    expect(show(backspace(typeKeys(stateOf('python', 'x = |'), '"')), 'python')).toBe('x = |')
    expect(show(backspace(typeKeys(stateOf('js', 'x = |'), '`')), 'js')).toBe('x = |')
  })

  it('still deletes both after typing in the pair and deleting it again', () => {
    let state = typeKeys(stateOf('python', 'x = |'), '(ab')
    state = backspace(backspace(state))
    expect(show(state, 'python')).toBe('x = (|)')
    expect(show(backspace(state), 'python')).toBe('x = |')
  })

  it('deletes only the opener when the closer was typed by hand, as VS Code does', () => {
    expect(show(backspace(stateOf('python', 'f(|)')), 'python')).toBe('f|)')
    expect(show(backspace(stateOf('js', "x = '|'")), 'js')).toBe("x = |'")
  })

  it('forgets a pair once the caret has left it', () => {
    let state = typeKeys(stateOf('python', 'x = |\ny = 1'), '(')
    state = state.update({ selection: { anchor: state.doc.length - 4 } }).state
    state = state.update({ selection: { anchor: '```python\nx = ('.length } }).state
    expect(show(backspace(state), 'python')).toBe('x = |)\ny = 1')
  })

  it('leaves every other Backspace alone, and does nothing in an editor without pairs', () => {
    expect(deletePairBackward(EditorState.create({ doc: '()', selection: { anchor: 1 } }))).toBeNull()
    expect(deletePairBackward(stateOf('python', 'ab|c'))).toBeNull()
    expect(deletePairBackward(stateOf('python', '⟦ab⟧'))).toBeNull()
  })
})

describe('Go to Bracket and Select to Bracket', () => {
  const go = (where: string, marked: string): string => {
    const state = stateOf(where, marked)
    const spec = goToBracket(state)
    return spec ? show(state.update(spec).state, where) : 'nothing'
  }

  it('goes from inside a pair to its closer, and from there to its opener', () => {
    expect(go('js', 'f(a, b|c)')).toBe('f(a, bc|)')
    expect(go('js', 'f(a, bc|)')).toBe('f|(a, bc)')
    expect(go('prose', '(a |b)')).toBe('(a b|)')
  })

  it('does not count a bracket in a string or a comment', () => {
    expect(go('js', 'f("(", |x)')).toBe('f("(", x|)')
    expect(go('python', 'f(a, # (\n  |b)')).toBe('f(a, # (\n  b|)')
  })

  it('does not count a bracket in inline code or a code block in prose', () => {
    expect(go('prose', '(a `)` |b)')).toBe('(a `)` b|)')
    expect(go('prose', '(a\n```js\n)\n```\n|b)')).toBe('(a\n```js\n)\n```\nb|)')
  })

  it('looks through the whole of a code file', () => {
    const state = stateOf('file', 'f(a, |b)', [python])
    expect(show(state.update(goToBracket(state)!).state, 'file')).toBe('f(a, b|)')
  })

  it('stays inside the block it starts in', () => {
    const state = stateOf('prose', '(\n```js\nx = |1\n```\n)')
    expect(goToBracket(state)).toBeNull()
  })

  it('selects the pair around the caret, brackets and all', () => {
    const state = stateOf('js', 'f(a, b|c)')
    expect(show(state.update(selectToBracket(state)!).state, 'js')).toBe('f⟦(a, bc)⟧')
    expect(selectToBracket(stateOf('js', 'x = |1'))).toBeNull()
  })
})

describe('the brackets’ language data, far down a long note (decision 656)', () => {
  /**
   * A note whose code block lies past what a new editor parses at once, and near enough for the brackets' rules to
   * parse to it within their budget on a slow machine: 3,000 repeats were past it on debian.
   */
  const farBlock = (): EditorState =>
    EditorState.create({
      doc: `${'Words go here.\n\n'.repeat(300)}\`\`\`js\nlet a = 1\n\`\`\``,
      extensions: [markdown({ base: markdownLanguage, codeLanguages: languages }), pairs()]
    })
  const inTheBlock = (state: EditorState): number => state.doc.toString().indexOf('= 1')

  it('parses nothing more when another rule, such as indenting on input, is asked for at every key', () => {
    const state = farBlock()
    expect(syntaxTreeAvailable(state, inTheBlock(state))).toBe(false)
    state.languageDataAt('indentOnInput', inTheBlock(state))
    expect(syntaxTreeAvailable(state, inTheBlock(state))).toBe(false)
  })

  it('still gives the block’s own brackets when they are asked for', () => {
    const state = farBlock()
    const near = stateOf('js', 'let a = |1')
    // Stone's own come first; a parsed block adds its grammar's after them.
    const [asked] = state.languageDataAt('closeBrackets', inTheBlock(state))
    expect(asked).toEqual(near.languageDataAt('closeBrackets', near.selection.main.head)[0])
    expect(asked).not.toEqual(near.languageDataAt('closeBrackets', 0)[0])
  })
})

describe('pairContextAt', () => {
  it('is prose outside blocks, the block’s language inside, and text on a fence line', () => {
    const state = stateOf('prose', '|a\n```python\nx = 1\n```\nb')
    expect(pairContextAt(state, 0)).toBe('prose')
    expect(pairContextAt(state, 5)).toBe('text')
    expect(pairContextAt(state, state.doc.toString().indexOf('x'))).toBe('python')
    expect(pairContextAt(state, state.doc.length)).toBe('prose')
  })

  it('is the language of a block left open to the end of the note, and text in an empty one', () => {
    const open = stateOf('prose', 'a\n```js\nx = |1')
    expect(pairContextAt(open, open.selection.main.head)).toBe('script')
    const empty = stateOf('prose', 'a\n```python\n|```\nb')
    expect(pairContextAt(empty, empty.selection.main.head)).toBe('text')
  })

  it('is the file’s language in a code file', () => {
    const state = stateOf('file', "x = '|'", [python])
    expect(pairContextAt(state, 0)).toBe('python')
    expect(show(typeKeys(stateOf('file', '# a |', [python]), "'"), 'file')).toBe("# a '|")
    expect(show(typeKeys(stateOf('file', 'x = |', [python]), "'"), 'file')).toBe("x = '|'")
  })

  it('pairs by the file’s rules alone when the editor has no grammar for it to parse', () => {
    expect(show(typeKeys(stateOf('file', 'x = |'), "'"), 'file')).toBe("x = '|'")
  })
})

describe('typing over a selection, for any text and any wrapping key', () => {
  it('keeps the selected text, now between the key and its closer, still selected', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }).filter((s) => !/[|⟦⟧\n\r`]/.test(s)), fc.constantFrom('(', '[', '{', '"', "'", '*', '_', '~', '$', '<'), (text, key) => {
        const state = typeKeys(stateOf('prose', `say ⟦${text}⟧ now`), key)
        const close = { '(': ')', '[': ']', '{': '}', '<': '>' }[key] ?? key
        expect(state.doc.toString()).toBe(`say ${key}${text}${close} now`)
        const range = state.selection.main
        expect(state.sliceDoc(range.from, range.to)).toBe(text)
      })
    )
  })
})
