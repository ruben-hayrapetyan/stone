import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { boundKeys, chordOnPlatform, eachKey, leftToFields, unshiftedKey } from '../../src/shared/chords'

describe('leftToFields', () => {
  it('leaves a bare key to the field being typed in, since it may be text or the field’s own key', () => {
    expect(['A', 'F', '1', 'Space', 'Enter', 'Escape', 'ArrowUp', 'Tab'].map(leftToFields)).toEqual(Array(8).fill(true))
  })

  it('gives a function key to the app, as VS Code does with F5 and F9 in its editor: it types nothing', () => {
    expect(['F1', 'F5', 'F9', 'F10', 'F11', 'F12', 'F19', 'F24'].map(leftToFields)).toEqual(Array(8).fill(false))
  })

  it('leaves alone what only looks like a function key', () => {
    expect(['F0', 'F25', 'F100', 'FF', 'f5'].map(leftToFields)).toEqual(Array(5).fill(true))
  })

  it('gives any chord with a modifier to the app', () => {
    expect(['Mod+A', 'Shift+F5', 'Ctrl+Alt+Enter'].map(leftToFields)).toEqual([false, false, false])
  })
})

describe('leftToFields, for any chord', () => {
  it('gives the app every chord with a modifier', () => {
    const mod = fc.constantFrom('Mod', 'Ctrl', 'Alt', 'Shift')
    fc.assert(
      fc.property(fc.array(mod, { minLength: 1, maxLength: 3 }), fc.string({ minLength: 1, maxLength: 6 }), (mods, key) => {
        expect(leftToFields([...mods, key.replace(/\+/g, 'x')].join('+'))).toBe(false)
      })
    )
  })
})

describe('chordOnPlatform', () => {
  it('keeps Ctrl apart from Mod on a Mac, where they are two keys', () => {
    expect(chordOnPlatform('Ctrl+`', true)).toBe('Ctrl+`')
    expect(chordOnPlatform('Mod+Ctrl+F', true)).toBe('Mod+Ctrl+F')
  })

  it('reads Ctrl as Mod elsewhere, where a Ctrl press is Mod and a Ctrl binding could never fire', () => {
    expect(chordOnPlatform('Ctrl+`', false)).toBe('Mod+`')
    expect(chordOnPlatform('Ctrl+Shift+`', false)).toBe('Mod+Shift+`')
    expect(chordOnPlatform('ctrl+Alt+Enter', false)).toBe('Mod+Alt+Enter')
  })

  it('does not name the one key twice when a binding has both', () => {
    expect(chordOnPlatform('Mod+Ctrl+F', false)).toBe('Mod+F')
  })

  it('leaves a chord without Ctrl as it is, the + key included', () => {
    expect(chordOnPlatform('Mod+Shift+K', false)).toBe('Mod+Shift+K')
    expect(chordOnPlatform('Mod++', false)).toBe('Mod++')
    expect(chordOnPlatform('Ctrl++', false)).toBe('Mod++')
    expect(chordOnPlatform('F5', false)).toBe('F5')
  })
})

describe('eachKey', () => {
  it('applies a change to each key of a two-key shortcut, and puts them back with one space', () => {
    expect(eachKey('Mod+K  Mod+S ', (key) => key.toLowerCase())).toBe('mod+k mod+s')
    expect(eachKey('Mod+S', (key) => `[${key}]`)).toBe('[Mod+S]')
  })
})

describe('chordOnPlatform with two keys', () => {
  it('reads each key’s Ctrl as Mod off the Mac, as it would one key’s', () => {
    expect(chordOnPlatform('Ctrl+K Ctrl+S', false)).toBe('Mod+K Mod+S')
    expect(chordOnPlatform('Ctrl+K Ctrl+S', true)).toBe('Ctrl+K Ctrl+S')
    expect(chordOnPlatform('Mod++ Ctrl++', false)).toBe('Mod++ Mod++')
  })
})

describe('chordOnPlatform, for any chord', () => {
  const modifier = fc.constantFrom('Mod', 'Ctrl', 'Alt', 'Shift')
  const key = fc.constantFrom('A', 'F5', '`', '-', '+', 'Enter', 'ArrowLeft')
  const chord = fc.tuple(fc.uniqueArray(modifier), key).map(([mods, k]) => [...mods, k].join('+'))

  it('has no Ctrl off the Mac, keeps its key, and changes nothing on a Mac', () => {
    fc.assert(
      fc.property(chord, (text) => {
        const elsewhere = chordOnPlatform(text, false)
        expect(elsewhere.split('+').slice(0, -1)).not.toContain('Ctrl')
        expect(elsewhere.endsWith(text.slice(text.lastIndexOf('+', text.length - 2) + 1))).toBe(true)
        expect(chordOnPlatform(text, true)).toBe(text)
      })
    )
  })
})

describe('unshiftedKey', () => {
  it('names a punctuation key by what it types without Shift, so Ctrl+Shift+` is not read as Ctrl+Shift+~', () => {
    expect(unshiftedKey('Backquote')).toBe('`')
    expect(unshiftedKey('Backslash')).toBe('\\')
    expect(unshiftedKey('BracketLeft')).toBe('[')
    expect(unshiftedKey('Slash')).toBe('/')
  })

  it('leaves other keys to be named as before', () => {
    expect(unshiftedKey('KeyA')).toBeNull()
    expect(unshiftedKey('Enter')).toBeNull()
  })
})

describe('boundKeys, the keys a binding in settings.json names (decision 270)', () => {
  it('reads a list of keys, and a single key written as a string, as VS Code writes one', () => {
    expect(boundKeys(['Mod+P', 'Mod+Alt+E'])).toEqual(['Mod+P', 'Mod+Alt+E'])
    expect(boundKeys('Mod+Alt+E')).toEqual(['Mod+Alt+E'])
    expect(boundKeys([])).toEqual([])
  })

  it('leaves out what is not a key, and reads anything else as no binding, so the command keeps its own', () => {
    expect(boundKeys(['Mod+P', 7, null])).toEqual(['Mod+P'])
    expect([boundKeys(7), boundKeys(null), boundKeys({ key: 'Mod+P' }), boundKeys(undefined)]).toEqual([null, null, null, null])
  })
})
