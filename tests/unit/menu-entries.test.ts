import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { onlyChanges, sameEntries, type MenuEntry } from '../../src/renderer/src/lib/menu-entries'

const zenOff: MenuEntry[] = [
  { id: 'save', label: 'Save this note', accelerator: 'CommandOrControl+S', enabled: true },
  { id: 'zen-mode', label: 'Zen mode', enabled: true }
]
const zenOn: MenuEntry[] = [zenOff[0], { id: 'zen-mode', label: 'Leave zen mode', enabled: true }]

function recorder(): { sent: MenuEntry[][]; publish: (entries: MenuEntry[]) => void } {
  const sent: MenuEntry[][] = []
  return { sent, publish: onlyChanges((entries) => sent.push(entries)) }
}

describe('sameEntries', () => {
  it('counts equal entries in new lists as the same', () => {
    expect(sameEntries(zenOff, zenOff.map((entry) => ({ ...entry })))).toBe(true)
  })

  it('tells a changed name apart', () => {
    expect(sameEntries(zenOff, zenOn)).toBe(false)
  })

  it('tells a changed, added or dropped key apart', () => {
    const rebound = [{ ...zenOff[0], accelerator: 'CommandOrControl+Shift+S' }, zenOff[1]]
    const unbound = [{ id: 'save', label: 'Save this note', enabled: true }, zenOff[1]]
    const bound = [zenOff[0], { ...zenOff[1], accelerator: 'F11' }]
    expect(sameEntries(zenOff, rebound)).toBe(false)
    expect(sameEntries(zenOff, unbound)).toBe(false)
    expect(sameEntries(zenOff, bound)).toBe(false)
  })

  it('tells a command that came or went apart', () => {
    expect(sameEntries(zenOff, zenOff.slice(0, 1))).toBe(false)
    expect(sameEntries(zenOff.slice(0, 1), zenOff)).toBe(false)
  })

  it('tells a different command in the same place apart', () => {
    expect(sameEntries(zenOff, [zenOff[0], { id: 'open-editors', label: 'Zen mode', enabled: true }])).toBe(false)
  })

  it('tells an item greyed or offered again apart (decision 634)', () => {
    expect(sameEntries(zenOff, [{ ...zenOff[0], enabled: false }, zenOff[1]])).toBe(false)
  })
})

describe('onlyChanges', () => {
  it('sends the first entries it is given', () => {
    const { sent, publish } = recorder()
    publish(zenOff)
    expect(sent).toEqual([zenOff])
  })

  it('sends nothing when the same names and keys come again', () => {
    const { sent, publish } = recorder()
    publish(zenOff)
    publish(zenOff.map((entry) => ({ ...entry })))
    expect(sent).toEqual([zenOff])
  })

  it('sends again when a name changes, and again when it changes back', () => {
    const { sent, publish } = recorder()
    publish(zenOff)
    publish(zenOn)
    publish(zenOn)
    publish(zenOff)
    expect(sent).toEqual([zenOff, zenOn, zenOff])
  })
})

describe('onlyChanges, for any run of states', () => {
  const entry = fc.record(
    {
      id: fc.constantFrom('a', 'b'),
      label: fc.constantFrom('Do it', 'Undo it'),
      accelerator: fc.constantFrom('F1', 'F2'),
      enabled: fc.boolean()
    },
    { requiredKeys: ['id', 'label', 'enabled'] }
  )

  it('sends each list that differs from the one before it, so the menu ends as the names are now', () => {
    fc.assert(
      fc.property(fc.array(fc.array(entry, { maxLength: 3 }), { minLength: 1, maxLength: 12 }), (states) => {
        const { sent, publish } = recorder()
        for (const state of states) publish(state)
        const changes = states.filter((state, i) => i === 0 || !sameEntries(states[i - 1], state))
        expect(sent).toEqual(changes)
        expect(sent[sent.length - 1]).toEqual(states[states.length - 1])
      })
    )
  })
})
