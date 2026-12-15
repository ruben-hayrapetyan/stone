import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { editorGivesUp } from '../../src/renderer/src/lib/editor-key-owner'

describe('editorGivesUp', () => {
  it('keeps the editor’s own key while nobody has changed it', () => {
    expect(editorGivesUp('Mod+F', 'find', {})).toBe(false)
  })

  it('gives it up when the key is bound to another command', () => {
    expect(editorGivesUp('Mod+F', 'find', { 'view-trash': ['Mod+F'] })).toBe(true)
  })

  it('gives it up when the key starts a pair, which needs it to reach the app', () => {
    expect(editorGivesUp('Mod+B', 'bold', { zen: ['Mod+B Mod+Z'] })).toBe(true)
  })

  it('gives it up when its command was given other keys instead', () => {
    expect(editorGivesUp('Mod+F', 'find', { find: ['Mod+Shift+F'] })).toBe(true)
    expect(editorGivesUp('Mod+F', 'find', { find: [] })).toBe(true)
  })

  it('keeps it when its command was given more keys beside it', () => {
    expect(editorGivesUp('Mod+F', 'find', { find: ['Mod+F', 'Mod+Shift+F'] })).toBe(false)
  })

  it('keeps it when another command has a key that only begins the same way', () => {
    expect(editorGivesUp('Mod+F', 'find', { search: ['Mod+F12'], other: ['Mod+Shift+F'] })).toBe(false)
  })
})

describe('editorGivesUp, for any bindings', () => {
  const key = fc.constantFrom('Mod+F', 'Mod+B', 'Mod+D', 'Mod+Shift+F')
  const id = fc.constantFrom('find', 'bold', 'view-trash', 'zen')
  const binding = fc.oneof(key, fc.tuple(key, key).map(([a, b]) => `${a} ${b}`))
  const bindings = fc.dictionary(id, fc.array(binding, { maxLength: 3 }))

  it('keeps the key exactly when no one else has it, and its command, if changed, still has it', () => {
    fc.assert(
      fc.property(key, id, bindings, (pressed, command, chosen) => {
        const othersHaveIt = Object.entries(chosen).some(
          ([other, keys]) => other !== command && keys.some((k) => k.split(' ')[0] === pressed)
        )
        const ownMoved = chosen[command] !== undefined && !chosen[command].includes(pressed)
        expect(editorGivesUp(pressed, command, chosen)).toBe(othersHaveIt || ownMoved)
      })
    )
  })
})
