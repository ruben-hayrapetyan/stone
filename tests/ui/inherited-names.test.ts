/**
 * A word every JavaScript object answers to, `constructor` or `__proto__`, is read as any other word (PROGRESS.md
 * decision 233). Opening a note with a code fence named `constructor` blanked the whole window: the editor looked the
 * name up in plain tables, found an inherited function, and threw while building the note's state. Inside drawn
 * figures the same words were read as a hash table's probe, a mark's colour, a type's kind, a memory region and an
 * accent (decision 234).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { ctl, newSession, ok, until, writeVault } from './ctl'

const { dir, vault } = newSession()

const FIGURES: Record<string, string> = {
  'Hash.md': '# Hash\n\n```hash\nprobe: constructor\nkeys: 1, 2\n```\n',
  'Algo.md': '# Algo\n\n```algo\narray: 5 3 8 1\nmark 1 constructor\n```\n',
  'Types.md': '# Types\n\n```types\nconstructor Foo\nclass Bar\n```\n',
  'Memory.md': '# Memory\n\n```memory\nconstructor:\n  a = 1\n```\n',
  'Boxes.md': '# Boxes\n\n```boxes\na #constructor\n```\n'
}

/** The figure a note draws, as its text and whether its markup holds a stringified built-in function. */
function figureIn(note: string): Promise<{ text: string; leaks: boolean }> {
  ok(dir, 'call', 'openNote', JSON.stringify(note))
  // Off the fence, where the editor shows the figure rather than its source.
  ok(dir, 'select', '1', '1')
  return until(
    () =>
      ok(dir, 'eval', `(() => {
        const figure = document.querySelector('.note[data-focused="true"] .cm-content .cm-embed--viz')
        return figure ? { text: figure.textContent, leaks: figure.outerHTML.includes('native code') } : null
      })()`).value as { text: string; leaks: boolean } | null,
    (figure) => figure !== null
  ) as Promise<{ text: string; leaks: boolean }>
}

const NOTE = [
  '# Inherited',
  '',
  '```constructor',
  'x = 1',
  '```',
  '',
  '```__proto__',
  'y = 2',
  '```',
  '',
  '> [!constructor] Odd callout',
  '> inside',
  '',
  'The end.',
  ''
].join('\n')

beforeAll(() => {
  writeVault(vault, { 'Inherited.md': NOTE, 'Other.md': '# Other\n', ...FIGURES })
  ok(dir, 'launch', '--vault', vault)
  ok(dir, 'call', 'openNote', JSON.stringify('Other.md'))
}, 120_000)

afterAll(() => {
  ctl(dir, 'quit')
})

describe('a fence named like an object’s own members (decision 233)', () => {
  it('opens as a code block, and the app stays up', async () => {
    ctl(dir, 'call', 'openNote', JSON.stringify('Inherited.md'))
    const text = await until(
      () => ok(dir, 'eval', `document.querySelector('.note[data-focused="true"] .cm-content')?.textContent ?? ''`).value as string,
      (content) => content.includes('The end.')
    )
    expect(text).toContain('x = 1')
    expect(ok(dir, 'eval', `document.getElementById('root')?.children.length ?? 0`).value).toBeGreaterThan(0)
  })
})

describe('a word named like an object’s own members, inside a figure (decision 234)', () => {
  it('is no way of resolving a hash table’s collisions', async () => {
    const text = (await figureIn('Hash.md')).text
    expect(text).toContain('is not a way of resolving collisions')
    expect(text).toContain('constructor')
  })

  it('marks an algorithm’s slot in the usual colour', async () => {
    const figure = await figureIn('Algo.md')
    expect(figure.text).not.toContain('is not a function')
    expect(figure.text).toContain('constructor')
    expect(figure.leaks).toBe(false)
  })

  it('is no kind of type, no memory region and no accent', async () => {
    for (const note of ['Types.md', 'Memory.md', 'Boxes.md']) {
      expect({ note, leaks: (await figureIn(note)).leaks }).toEqual({ note, leaks: false })
    }
  })
})
