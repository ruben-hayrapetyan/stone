import fc from 'fast-check'
import { EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { fromStore, isEdit, mirrorChange } from '../../src/renderer/src/editor/store-sync'

const applied = (current: string, next: string): string => {
  const change = mirrorChange(current, next)
  return change ? EditorState.create({ doc: current }).update({ changes: change }).state.doc.toString() : current
}

describe('the change that shows the store’s text in the editor', () => {
  it('inserts only what is new', () => {
    expect(mirrorChange('Hello world.', 'Hello there world.')).toEqual({ from: 6, to: 6, insert: 'there ' })
  })

  it('replaces only the word that differs', () => {
    expect(mirrorChange('a cat sat', 'a dog sat')).toEqual({ from: 2, to: 5, insert: 'dog' })
  })

  it('removes only what is gone', () => {
    expect(mirrorChange('red green blue', 'red blue')).toEqual({ from: 4, to: 10, insert: '' })
  })

  it('replaces everything when the two share nothing', () => {
    expect(mirrorChange('abc', 'xyz')).toEqual({ from: 0, to: 3, insert: 'xyz' })
  })

  it('fills an empty note, and empties a full one', () => {
    expect(mirrorChange('', 'New.')).toEqual({ from: 0, to: 0, insert: 'New.' })
    expect(mirrorChange('Old.', '')).toEqual({ from: 0, to: 4, insert: '' })
  })

  it('does not count a letter shared by the start and the end twice', () => {
    expect(mirrorChange('aaa', 'aaaa')).toEqual({ from: 3, to: 3, insert: 'a' })
  })

  it('is nothing when the editor already shows the store’s text', () => {
    expect(mirrorChange('Same.', 'Same.')).toBeNull()
  })
})

describe('the change for whole lines added or removed, as a block above another (third audit, files-search 10)', () => {
  const block = (code: string): string => `\`\`\`python\n${code}\n\`\`\`\n`
  const first = block('print("hello")')
  const added = block('print("inserted outside")')

  it('adds the lines in front of the line that was first, so that line keeps its place', () => {
    const before = `# Python\n\n${first}`
    const after = `# Python\n\n${added}\n${first}`
    expect(mirrorChange(before, after)).toEqual({ from: 9, to: 9, insert: `\n${added}` })
  })

  it('removes the lines from their start, so the line after them keeps its place', () => {
    const before = `# Python\n\n${added}\n${first}`
    const after = `# Python\n\n${first}`
    expect(mirrorChange(before, after)).toEqual({ from: 9, to: 9 + added.length + 1, insert: '' })
  })

  it('leaves a change within a line where it is', () => {
    expect(mirrorChange('one\ntwo\n', 'one\ntwwo\n')).toEqual({ from: 6, to: 6, insert: 'w' })
  })
})

describe('the change for whole lines added or removed, for any lines (third audit, files-search 10)', () => {
  const line = fc.constantFrom('```python', '```', 'print(1)', 'print(2)', '', '# H')

  it('turns the text into the store’s, at a line’s start and ending in a line’s end where it can', () => {
    fc.assert(
      fc.property(fc.array(line, { maxLength: 6 }), fc.array(line, { minLength: 1, maxLength: 3 }), fc.nat(),
        (lines, extra, at) => {
          const where = at % (lines.length + 1)
          const before = lines.map((text) => `${text}\n`).join('')
          const joined = [...lines.slice(0, where), ...extra, ...lines.slice(where)]
          const after = joined.map((text) => `${text}\n`).join('')
          const forward = mirrorChange(before, after)!
          const backward = mirrorChange(after, before)!
          expect(applied(before, after)).toBe(after)
          expect(applied(after, before)).toBe(before)
          expect(forward.from === 0 || before[forward.from - 1] === '\n').toBe(true)
          expect(forward.insert.endsWith('\n')).toBe(true)
          expect(backward.from === 0 || after[backward.from - 1] === '\n').toBe(true)
          expect(after.slice(backward.from, backward.to).endsWith('\n')).toBe(true)
        }
      )
    )
  })
})

describe('whether an editor update holds an edit to hand to the store', () => {
  const state = EditorState.create({ doc: 'Text.' })
  const typed = state.update({ changes: { from: 5, insert: ' More.' } })
  const shownFromStore = state.update({ changes: { from: 5, insert: ' From disk.' }, annotations: fromStore.of(true) })
  const caretMoved = state.update({ selection: { anchor: 1 } })

  it('does for text typed in the editor', () => {
    expect(isEdit([typed])).toBe(true)
  })

  // Decision 130: handed back, a reload from disk marked the note unsaved and wrote it again.
  it('does not for text the store already holds, shown in the editor', () => {
    expect(isEdit([shownFromStore])).toBe(false)
  })

  it('does not when only the caret moved', () => {
    expect(isEdit([caretMoved])).toBe(false)
  })

  it('does when typing comes in the same update as text from the store', () => {
    expect(isEdit([shownFromStore, typed])).toBe(true)
  })
})

describe('the change that shows the store’s text, for any two texts', () => {
  const text = fc.string({ maxLength: 12, unit: fc.constantFrom('a', 'b', ' ', '\n', 'é') })

  it('turns the editor’s text into the store’s', () => {
    fc.assert(
      fc.property(text, text, (current, next) => {
        expect(applied(current, next)).toBe(next)
      })
    )
  })

  it('is nothing exactly when the two are the same', () => {
    fc.assert(
      fc.property(text, text, (current, next) => {
        expect(mirrorChange(current, next) === null).toBe(current === next)
      })
    )
  })

  it('leaves alone the text the two share at the start and at the end, so a caret there stays put', () => {
    fc.assert(
      fc.property(text, text, (current, next) => {
        const change = mirrorChange(current, next)
        fc.pre(change !== null)
        expect(current.slice(0, change!.from)).toBe(next.slice(0, change!.from))
        expect(current.slice(change!.to)).toBe(next.slice(next.length - (current.length - change!.to)))
        // The shared start is kept whole: the change begins where the two first differ, or, for whole lines added or
        // removed, at the start of the first line equal to theirs (third audit, files-search 10).
        const { from, to, insert } = change!
        const endsLines = insert === '' ? current[to - 1] === '\n' : from === to && insert.endsWith('\n')
        const wholeLines = (from === 0 || current[from - 1] === '\n') && endsLines
        if (change!.from < Math.min(current.length, next.length) && !wholeLines) {
          expect(current[change!.from]).not.toBe(next[change!.from])
        }
      })
    )
  })

  it('inserts text added at the end at the end, where the caret of someone typing is', () => {
    fc.assert(
      fc.property(text, text, (start, added) => {
        fc.pre(added.length > 0)
        expect(mirrorChange(start, start + added)).toEqual({ from: start.length, to: start.length, insert: added })
      })
    )
  })
})
