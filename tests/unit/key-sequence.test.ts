import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  bindingsOf, firstKey, keysThatRun, menuKey, reachable, secondKey, type Bindings
} from '../../src/renderer/src/lib/key-sequence'

/** The shortcuts Stone ships with, as far as these examples need them. */
const stone = bindingsOf<string>([
  ['Mod+K', 'palette'],
  ['Mod+Shift+P', 'palette'],
  ['Mod+S', 'save'],
  ['Mod+K Mod+S', 'keyboard-shortcuts'],
  ['Mod+K Mod+T', 'choose-theme'],
  ['Mod+J L', 'zen-mode'],
  ['Mod+J Escape', 'escape-pair']
])

describe('bindingsOf', () => {
  it('sorts one-key and two-key shortcuts, and knows which keys start a pair', () => {
    expect([...stone.single.keys()]).toEqual(['Mod+K', 'Mod+Shift+P', 'Mod+S'])
    expect(stone.pairs.get('Mod+K Mod+T')).toBe('choose-theme')
    expect([...stone.firsts]).toEqual(['Mod+K', 'Mod+J'])
  })

  it('lets the later of two commands keep a shortcut both claim, as the settings list warns', () => {
    const both = bindingsOf([
      ['Mod+J', 'first'],
      ['Mod+J', 'second'],
      ['Mod+K Mod+T', 'first'],
      ['Mod+K Mod+T', 'second']
    ])
    expect(both.single.get('Mod+J')).toBe('second')
    expect(both.pairs.get('Mod+K Mod+T')).toBe('second')
  })

  it('ignores a shortcut of three keys or none, which nothing can press', () => {
    const odd = bindingsOf([
      ['Mod+K Mod+K Mod+K', 'three'],
      ['', 'none']
    ])
    expect(odd.single.size + odd.pairs.size + odd.firsts.size).toBe(0)
  })
})

describe('firstKey', () => {
  it('runs a one-key shortcut', () => {
    expect(firstKey(stone, 'Mod+S')).toEqual({ kind: 'run', command: 'save' })
  })

  it('lets a key no shortcut uses go on to the editor or the field', () => {
    expect(firstKey(stone, 'Mod+B')).toEqual({ kind: 'pass' })
    expect(firstKey(stone, 'Mod+T')).toEqual({ kind: 'pass' })
  })

  it('waits for a second key after a key that only starts pairs', () => {
    expect(firstKey(stone, 'Mod+J')).toEqual({ kind: 'wait', own: null, waiting: { first: 'Mod+J', ownRan: false } })
  })

  it('runs ⌘K’s own command at once, the palette, and still waits for a second key', () => {
    expect(firstKey(stone, 'Mod+K')).toEqual({ kind: 'wait', own: 'palette', waiting: { first: 'Mod+K', ownRan: true } })
  })
})

describe('secondKey after a key that only starts pairs', () => {
  const waiting = { first: 'Mod+J', ownRan: false }

  it('runs the pair', () => {
    expect(secondKey(stone, waiting, 'L')).toEqual({ kind: 'run', command: 'zen-mode' })
  })

  it('takes a key that finishes no pair, so it is neither typed nor run, and names the two keys', () => {
    expect(secondKey(stone, waiting, 'X')).toEqual({ kind: 'miss', keys: 'Mod+J X' })
    expect(secondKey(stone, waiting, 'Mod+S')).toEqual({ kind: 'miss', keys: 'Mod+J Mod+S' })
  })

  it('cancels on Escape, unless Escape finishes a pair', () => {
    expect(secondKey(stone, { first: 'Mod+K', ownRan: false }, 'Escape')).toEqual({ kind: 'cancel' })
    expect(secondKey(stone, waiting, 'Escape')).toEqual({ kind: 'run', command: 'escape-pair' })
  })
})

describe('secondKey after ⌘K, which opened the palette of its own', () => {
  const waiting = { first: 'Mod+K', ownRan: true }

  it('runs a pair whose second key holds ⌘', () => {
    expect(secondKey(stone, waiting, 'Mod+T')).toEqual({ kind: 'run', command: 'choose-theme' })
    expect(secondKey(stone, waiting, 'Mod+S')).toEqual({ kind: 'run', command: 'keyboard-shortcuts' })
  })

  it('leaves any other key to be answered as a key of its own: typed into the palette, pasted, or its own shortcut', () => {
    expect(secondKey(stone, waiting, 'T')).toBeNull()
    expect(secondKey(stone, waiting, 'Escape')).toBeNull()
    expect(secondKey(stone, waiting, 'Mod+V')).toBeNull()
    expect(secondKey(stone, waiting, 'Mod+K')).toBeNull()
  })

  it('leaves a pair without ⌘ in its second key to the palette as well, so typing there is never taken', () => {
    const typed = bindingsOf([
      ['Mod+K', 'palette'],
      ['Mod+K Z', 'zen-mode'],
      ['Mod+K Shift+Z', 'zen-mode']
    ])
    expect(secondKey(typed, waiting, 'Z')).toBeNull()
    expect(secondKey(typed, waiting, 'Shift+Z')).toBeNull()
  })
})

describe('reachable', () => {
  it('says a pair can be pressed when its first key runs nothing of its own, or its second key holds ⌘', () => {
    expect(reachable('Mod+K Mod+T', stone)).toBe(true)
    expect(reachable('Mod+J L', stone)).toBe(true)
    expect(reachable('Mod+S', stone)).toBe(true)
  })

  it('says it cannot when ⌘K’s palette would take the second key as typing', () => {
    expect(reachable('Mod+K Z', stone)).toBe(false)
    expect(reachable('Mod+K Shift+Enter', stone)).toBe(false)
  })
})

describe('menuKey', () => {
  const undo = bindingsOf([
    ['Mod+K Mod+Z', 'undo'],
    ['Mod+Shift+Z', 'undo'],
    ['F9', 'undo']
  ])

  it('gives the menu the first one-key shortcut, since a native menu cannot show two keys', () => {
    expect(menuKey('undo', ['Mod+K Mod+Z', 'Mod+Shift+Z', 'F9'], undo)).toBe('Mod+Shift+Z')
    expect(menuKey('undo', ['Mod+K Mod+Z'], undo)).toBeUndefined()
    expect(menuKey('undo', [], undo)).toBeUndefined()
  })

  it('leaves out a key a later command has taken, since it no longer runs this one (decision 167)', () => {
    const taken = bindingsOf([
      ['Mod+,', 'settings'],
      ['F1', 'settings'],
      ['Mod+,', 'open-folder']
    ])
    expect(menuKey('settings', ['Mod+,', 'F1'], taken)).toBe('F1')
    expect(menuKey('open-folder', ['Mod+,'], taken)).toBe('Mod+,')
  })
})

// The palette, the start page and the tips showed a key a later command had taken (decision 675).
describe('keysThatRun', () => {
  const table = bindingsOf([
    ['Mod+P', 'go-to-file'],
    ['F2', 'go-to-file'],
    ['Mod+K Mod+P', 'go-to-file'],
    ['Mod+P', 'view-trash'],
    ['Mod+K Mod+T', 'theme'],
    ['Mod+K Mod+T', 'trash-all'],
    ['Mod+K', 'palette'],
    ['Mod+K T', 'tidy']
  ])

  it('keeps the keys and the pairs that still run the command, in their order', () => {
    expect(keysThatRun('go-to-file', ['F2', 'Mod+K Mod+P'], table)).toEqual(['F2', 'Mod+K Mod+P'])
  })

  it('leaves out a key or a pair a later command has taken', () => {
    expect(keysThatRun('go-to-file', ['Mod+P', 'F2'], table)).toEqual(['F2'])
    expect(keysThatRun('view-trash', ['Mod+P'], table)).toEqual(['Mod+P'])
    expect(keysThatRun('theme', ['Mod+K Mod+T'], table)).toEqual([])
  })

  it('leaves out a pair that cannot be pressed, its second key taken by the palette its first opens', () => {
    expect(keysThatRun('tidy', ['Mod+K T'], table)).toEqual([])
  })
})

describe('key sequences, for any shortcuts', () => {
  const key = fc.constantFrom('Mod+K', 'Mod+J', 'Mod+T', 'Mod+S', 'K', 'T', 'Escape', 'Shift+T', 'F5')
  const binding = fc.oneof(key, fc.tuple(key, key).map(([a, b]) => `${a} ${b}`))
  const command = fc.constantFrom('a', 'b', 'c', 'd')
  const shortcuts = fc.array(fc.tuple(binding, command), { maxLength: 12 }).map((entries) => bindingsOf(entries))

  it('never runs a two-key shortcut from its first key alone', () => {
    fc.assert(
      fc.property(shortcuts, key, (bindings, pressed) => {
        const step = firstKey(bindings, pressed)
        if (step.kind === 'run') expect(step.command).toBe(bindings.single.get(pressed))
        if (step.kind === 'wait') expect(step.own).toBe(bindings.single.get(pressed) ?? null)
        if (step.kind === 'pass') expect(bindings.single.has(pressed) || bindings.firsts.has(pressed)).toBe(false)
      })
    )
  })

  it('keeps every key after a first key that ran nothing, so it is never typed', () => {
    fc.assert(
      fc.property(shortcuts, key, key, (bindings, first, second) => {
        expect(secondKey(bindings, { first, ownRan: false }, second)).not.toBeNull()
      })
    )
  })

  it('answers a key without ⌘ after ⌘K as if nothing were waiting', () => {
    fc.assert(
      fc.property(shortcuts, key, key, (bindings: Bindings<string>, first, second) => {
        fc.pre(!second.startsWith('Mod+'))
        expect(secondKey(bindings, { first, ownRan: true }, second)).toBeNull()
      })
    )
  })

  it('runs every pair it calls reachable, pressed key by key', () => {
    fc.assert(
      fc.property(shortcuts, (bindings) => {
        for (const [pair, owner] of bindings.pairs) {
          if (!reachable(pair, bindings)) continue
          const [first, second] = pair.split(' ')
          const start = firstKey(bindings, first)
          expect(start.kind).toBe('wait')
          if (start.kind !== 'wait') return
          expect(secondKey(bindings, start.waiting, second)).toEqual({ kind: 'run', command: owner })
        }
      })
    )
  })

  it('shows a key in the menu only against the command that key runs (decision 167)', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(binding, command), { maxLength: 12 }), (entries) => {
        const table = bindingsOf(entries)
        for (const owner of ['a', 'b', 'c', 'd']) {
          const shown = menuKey(owner, entries.filter(([, held]) => held === owner).map(([keys]) => keys), table)
          if (shown === undefined) continue
          const pressed = firstKey(table, shown)
          expect(pressed.kind === 'run' ? pressed.command : pressed.kind === 'wait' ? pressed.own : null).toBe(owner)
        }
      })
    )
  })
})
