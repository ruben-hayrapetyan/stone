/**
 * The change a split of a code or text file takes when another split of the file is typed in (PROGRESS.md decision
 * 613, the fourth audit's tabs-windows 1). Each split had its own document and they drifted apart, so the one written
 * last replaced the other's typing.
 */
import fc from 'fast-check'
import { ChangeSet, EditorState, Text, type ChangeSpec } from '@codemirror/state'
import { describe, expect, it } from 'vitest'
import { followedChange } from '../../src/renderer/src/editor/split-follow'

const text = (s: string): Text => Text.of(s.split('\n'))
const applied = (shown: string, change: ChangeSpec | null): string =>
  change === null ? shown : EditorState.create({ doc: shown }).update({ changes: change }).state.doc.toString()

/** What a split showing `before` turns into when `spec` is typed in it. */
function typed(before: string, spec: ChangeSpec): { changes: ChangeSet; after: Text } {
  const changes = ChangeSet.of(spec, before.length)
  return { changes, after: changes.apply(text(before)) }
}

describe('the change a split takes when another split of its file is typed in (decision 613)', () => {
  it('is the same change, when it showed what the typed split showed', () => {
    const { changes, after } = typed('a = 1\nb = 2\n', { from: 5, insert: ' # left' })
    const change = followedChange(text('a = 1\nb = 2\n'), text('a = 1\nb = 2\n'), changes, after)
    expect(change).toBe(changes)
    expect(applied('a = 1\nb = 2\n', change)).toBe('a = 1 # left\nb = 2\n')
  })

  it('brings it to the typed text, when it showed something else', () => {
    const { changes, after } = typed('a = 1\nb = 2\n', { from: 0, insert: '# top\n' })
    const change = followedChange(text('a = 1\nb = 2\nc = 3\n'), text('a = 1\nb = 2\n'), changes, after)
    expect(applied('a = 1\nb = 2\nc = 3\n', change)).toBe('# top\na = 1\nb = 2\n')
  })

  it('is nothing, when it already shows the typed text', () => {
    const { changes, after } = typed('a', { from: 1, insert: 'b' })
    expect(followedChange(text('ab'), text('a'), changes, after)).toBeNull()
  })
})

describe('the change a split takes, for any texts and typing', () => {
  it('leaves it showing exactly the typed text', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 40 }),
        fc.string({ maxLength: 40 }),
        fc.nat(),
        fc.nat(),
        fc.string({ maxLength: 10 }),
        fc.boolean(),
        (before, other, a, b, insert, same) => {
          const from = Math.min(a, b) % (before.length + 1)
          const to = Math.min(from + (Math.max(a, b) % 5), before.length)
          const { changes, after } = typed(before, { from, to, insert })
          const shown = same ? before : other
          expect(applied(shown, followedChange(text(shown), text(before), changes, after))).toBe(after.toString())
        }
      )
    )
  })
})
