import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bindingMatches, clashText } from '../../src/renderer/src/lib/keybinding-search'

describe('bindingMatches', () => {
  it('finds a command by part of its name, whatever the case', () => {
    expect(bindingMatches('SIDE', 'Toggle the sidebar', ['Mod+\\'])).toBe(true)
    expect(bindingMatches('terminal', 'Toggle the sidebar', ['Mod+\\'])).toBe(false)
  })

  it('finds a command by its keys, written as they are stored', () => {
    expect(bindingMatches('mod+shift+f', 'Search the whole vault', ['Mod+Shift+F'])).toBe(true)
    expect(bindingMatches('Mod+K', 'Search the whole vault', ['Mod+Shift+F'])).toBe(false)
  })

  it('finds it by the names people call the keys, with spaces, + or - between them', () => {
    const keys = ['Mod+Shift+F']
    for (const typed of ['cmd shift f', 'ctrl+shift+f', 'command-shift-f', '⌘⇧F', 'Cmd+Shift+F']) expect(bindingMatches(typed, 'x', keys)).toBe(true)
    expect(bindingMatches('alt enter', 'x', ['Alt+Enter'])).toBe(true)
    expect(bindingMatches('option enter', 'x', ['Alt+Enter'])).toBe(true)
    expect(bindingMatches('⌃`', 'x', ['Ctrl+`'])).toBe(true)
  })

  it('finds a chord whose key is the plus sign, typed as + or as plus', () => {
    expect(bindingMatches('cmd +', 'Zoom in', ['Mod++'])).toBe(true)
    expect(bindingMatches('cmd++', 'Zoom in', ['Mod++'])).toBe(true)
    expect(bindingMatches('cmd plus', 'Zoom in', ['Mod++'])).toBe(true)
    expect(bindingMatches('cmd -', 'Zoom in', ['Mod++'])).toBe(false)
  })

  it('finds a chord by part of it, so one key lists everything it takes part in', () => {
    expect(bindingMatches('shift f', 'x', ['Mod+Shift+F'])).toBe(true)
  })

  it('finds a two-key shortcut by both its keys or by either, as stored or as people say them', () => {
    const keys = ['Mod+K Mod+S']
    for (const typed of ['cmd k cmd s', 'Mod+K Mod+S', '⌘K ⌘S', 'cmd k', 'cmd s']) expect(bindingMatches(typed, 'x', keys)).toBe(true)
    expect(bindingMatches('cmd j', 'x', keys)).toBe(false)
  })

  it('matches everything while nothing is typed', () => {
    expect(bindingMatches('  ', 'x', [])).toBe(true)
  })
})

describe('clashText', () => {
  it('names the other command a chord also runs', () => {
    expect(clashText(['Toggle the sidebar'])).toBe('Also bound to “Toggle the sidebar”. Only one of them will run.')
  })

  it('names two, and counts beyond that', () => {
    expect(clashText(['A', 'B'])).toBe('Also bound to “A” and “B”. Only one of them will run.')
    expect(clashText(['A', 'B', 'C'])).toBe('Also bound to “A” and 2 others. Only one of them will run.')
  })

  it('says nothing when nothing else has the chord', () => {
    expect(clashText([])).toBeNull()
  })
})

describe('bindingMatches, for any binding', () => {
  it('finds every command by each of its own chords as stored', () => {
    const chord = fc.tuple(fc.subarray(['Mod', 'Ctrl', 'Alt', 'Shift']), fc.constantFrom('A', 'F5', 'Enter', '`', '-')).map(([mods, key]) => [...mods, key].join('+'))
    fc.assert(
      fc.property(fc.array(fc.oneof(chord, fc.tuple(chord, chord).map((pair) => pair.join(' '))), { minLength: 1, maxLength: 3 }), (chords) => {
        for (const one of chords) expect(bindingMatches(one, 'some command', chords)).toBe(true)
      })
    )
  })
})
