import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { leftToApp } from '../../src/renderer/src/lib/editor-keys'

const bindings = [
  { key: 'Mod-`', run: 'inline code' },
  { key: 'Alt-ArrowLeft', mac: 'Ctrl-ArrowLeft', run: 'syntax left' },
  { key: 'Alt-ArrowRight', mac: 'Ctrl-ArrowRight', run: 'syntax right' },
  { key: 'Mod-b', run: 'bold' },
  { mac: 'Cmd-Backspace', run: 'delete line start' }
]
const runs = (list: { run: string }[]): string[] => list.map((binding) => binding.run)

describe('leftToApp', () => {
  it('keeps every binding on a Mac, where the app’s keys for these are others', () => {
    expect(leftToApp(bindings, true)).toEqual(bindings)
  })

  it('drops, off the Mac, the keys the app uses there: Ctrl+` for the terminal, Alt+Left and Alt+Right for back and forward', () => {
    expect(runs(leftToApp(bindings, false))).toEqual(['bold', 'delete line start'])
  })
})

describe('leftToApp, for any bindings', () => {
  it('only ever removes bindings, and never one whose key the app does not use', () => {
    const binding = fc.record({ key: fc.constantFrom('Mod-`', 'Alt-ArrowLeft', 'Alt-ArrowRight', 'Mod-b', 'Enter', 'Alt-ArrowUp'), run: fc.string() })
    fc.assert(
      fc.property(fc.array(binding), fc.boolean(), (list, isMac) => {
        const kept = leftToApp(list, isMac)
        expect(list).toEqual(expect.arrayContaining(kept))
        for (const dropped of list.filter((b) => !kept.includes(b))) expect(['Mod-`', 'Alt-ArrowLeft', 'Alt-ArrowRight']).toContain(dropped.key)
      })
    )
  })
})
