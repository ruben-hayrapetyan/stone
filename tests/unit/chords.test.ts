import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { leftToFields } from '../../src/shared/chords'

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
