import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { RECENT_VAULTS, forgetVault, rememberVault, vaultLabels } from '../../src/shared/recent-vaults'

describe('rememberVault', () => {
  it('puts the vault first, once, and keeps the list short', () => {
    expect(rememberVault(['/a', '/b'], '/b')).toEqual(['/b', '/a'])
    const many = Array.from({ length: RECENT_VAULTS + 3 }, (_, i) => `/v${i}`)
    expect(rememberVault(many, '/new')).toHaveLength(RECENT_VAULTS)
    expect(rememberVault(many, '/new')[0]).toBe('/new')
  })

  it('treats a trailing slash as the same folder', () => {
    expect(rememberVault(['/a/b'], '/a/b/')).toEqual(['/a/b'])
    expect(rememberVault(['/a'], '/')).toEqual(['/', '/a'])
  })
})

describe('forgetVault', () => {
  it('takes a vault off the list', () => {
    expect(forgetVault(['/a', '/b'], '/a/')).toEqual(['/b'])
  })
})

describe('vaultLabels', () => {
  it('names each vault by its folder, with the folder it sits in to tell two of a name apart', () => {
    expect(vaultLabels(['/home/r/Notes', '/work/Notes', '/home/r/Uni'])).toEqual([
      { path: '/home/r/Notes', name: 'Notes', where: '/home/r' },
      { path: '/work/Notes', name: 'Notes', where: '/work' },
      { path: '/home/r/Uni', name: 'Uni', where: '/home/r' }
    ])
  })

  it('reads Windows paths too', () => {
    expect(vaultLabels(['C:\\Users\\r\\Notes'])).toEqual([{ path: 'C:\\Users\\r\\Notes', name: 'Notes', where: 'C:\\Users\\r' }])
  })

  it('names a root folder by itself, and one just under the root as in /', () => {
    expect(vaultLabels(['/'])).toEqual([{ path: '/', name: '/', where: '' }])
    expect(vaultLabels(['/Notes'])).toEqual([{ path: '/Notes', name: 'Notes', where: '/' }])
  })
})

describe('recent vaults, for any paths', () => {
  it('never holds a folder twice or more than the limit, and the last one opened leads', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom('/a', '/b', '/c/', '/c', '/d/e'), { maxLength: 30 }), (opened) => {
        const list = opened.reduce<string[]>((acc, path) => rememberVault(acc, path), [])
        expect(new Set(list).size).toBe(list.length)
        expect(list.length).toBeLessThanOrEqual(RECENT_VAULTS)
        if (opened.length) expect(list[0]).toBe(opened.at(-1)!.replace(/\/$/, ''))
      })
    )
  })
})
