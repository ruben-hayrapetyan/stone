import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { armedAfter } from '../../src/renderer/src/lib/tab-release'

const after = (keys: string[]): boolean => keys.reduce(armedAfter, false)

describe('armedAfter', () => {
  it('arms on Escape, so the Tab straight after it can leave the editor', () => {
    expect(after(['Escape'])).toBe(true)
  })

  it('disarms on any other key, so a Tab pressed later indents as usual', () => {
    expect(after(['Escape', 'a'])).toBe(false)
    expect(after(['Escape', 'ArrowLeft'])).toBe(false)
    expect(after(['Escape', 'Enter'])).toBe(false)
  })

  it('ignores a modifier pressed on its own, which is part of the next chord rather than a key', () => {
    expect(after(['Escape', 'Shift'])).toBe(true)
    expect(after(['Escape', 'Meta', 'Control', 'Alt'])).toBe(true)
  })

  it('leaves Tab to the Tab handler, which uses the release and ends it', () => {
    expect(after(['Escape', 'Tab'])).toBe(true)
    expect(after(['Tab'])).toBe(false)
  })

  it('starts disarmed and stays so without an Escape', () => {
    expect(after([])).toBe(false)
    expect(after(['a', 'b', 'Shift'])).toBe(false)
  })
})

describe('armedAfter, for any keys', () => {
  const key = fc.constantFrom('Escape', 'Tab', 'Shift', 'Meta', 'a', 'ArrowLeft', 'Enter', ' ')
  it('is armed exactly when the last key that is not a modifier or Tab was Escape', () => {
    fc.assert(
      fc.property(fc.array(key, { maxLength: 20 }), (keys) => {
        const counted = keys.filter((k) => !['Shift', 'Meta', 'Tab'].includes(k))
        expect(after(keys)).toBe(counted[counted.length - 1] === 'Escape')
      })
    )
  })
})
