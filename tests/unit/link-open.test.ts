import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { linkOpenFor } from '../../src/renderer/src/lib/link-open'

const click = (keys: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey', boolean>> = {}) => ({
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  ...keys
})

describe('linkOpenFor, on a Mac', () => {
  it('follows a plain click in the same tab', () => {
    expect(linkOpenFor(click(), true)).toBe('here')
  })

  it('opens ⌘-click in a new tab, and ⌘⌥-click in a split beside', () => {
    expect(linkOpenFor(click({ metaKey: true }), true)).toBe('tab')
    expect(linkOpenFor(click({ metaKey: true, altKey: true }), true)).toBe('split')
  })

  it('leaves Ctrl to the system, which treats Ctrl-click as a right click', () => {
    expect(linkOpenFor(click({ ctrlKey: true }), true)).toBe('here')
  })
})

describe('linkOpenFor, elsewhere', () => {
  it('opens Ctrl-click in a new tab, and Ctrl+Alt-click in a split beside', () => {
    expect(linkOpenFor(click({ ctrlKey: true }), false)).toBe('tab')
    expect(linkOpenFor(click({ ctrlKey: true, altKey: true }), false)).toBe('split')
  })

  it('does not read the Windows key as a modifier', () => {
    expect(linkOpenFor(click({ metaKey: true }), false)).toBe('here')
  })
})

describe('linkOpenFor, for any keys', () => {
  it('opens elsewhere only with the platform key held', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), (metaKey, ctrlKey, altKey, shiftKey, mac) => {
        const mode = linkOpenFor({ metaKey, ctrlKey, altKey, shiftKey }, mac)
        const platformKey = mac ? metaKey : ctrlKey
        expect(mode === 'here').toBe(!platformKey)
        if (platformKey) expect(mode).toBe(altKey ? 'split' : 'tab')
      })
    )
  })
})
