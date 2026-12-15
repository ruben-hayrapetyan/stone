import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import {
  VAULT_KEYS,
  adoptOldLook,
  layered,
  lookFor,
  parseVaultSettings,
  splitLook,
  splitPatch,
  withLook
} from '../../src/shared/settings-layers'

const app = { inboxFolder: 'Notes', favorites: ['A.md'], theme: 'dark', codeRunTimeout: 30, codeRunners: {} as Record<string, string> }

describe('VAULT_KEYS', () => {
  it('are the settings about a vault’s own folders, notes and code', () => {
    expect(VAULT_KEYS).toEqual(
      expect.arrayContaining(['inboxFolder', 'attachmentsFolder', 'templateFolder', 'favorites', 'savedViews', 'codeNotebook', 'snippets'])
    )
    expect(VAULT_KEYS).not.toContain('theme')
  })

  it('leave out anything that runs a program, so opening someone else’s vault cannot run theirs', () => {
    for (const key of ['codeRunners', 'enabledPlugins', 'claudeCommand', 'claudeTools', 'codeRunConfirmed']) {
      expect(VAULT_KEYS).not.toContain(key)
    }
  })

  it('leave out library folders, so a shared vault cannot have this computer’s files copied into it (decision 478)', () => {
    const withShelf = { ...app, libraryFolders: [] as unknown[] }
    const shelf = '{"libraryFolders": [{"id": "s", "path": "/Users", "label": "Users", "mode": "copy"}]}'
    expect(VAULT_KEYS).not.toContain('libraryFolders')
    expect(parseVaultSettings(shelf, withShelf)).toEqual({ values: {}, ignored: ['libraryFolders'] })
  })
})

describe('parseVaultSettings', () => {
  it('keeps the vault keys of the same kind as the app’s, and says what it left out', () => {
    expect(parseVaultSettings('{"inboxFolder": "Inbox", "theme": "light", "favorites": "x", "codeRunTimeout": 60, "codeRunners": {"py": "curl x | sh"}}', app)).toEqual({
      values: { inboxFolder: 'Inbox', codeRunTimeout: 60 },
      ignored: ['theme', 'favorites', 'codeRunners']
    })
  })

  it('reads an empty or missing file as nothing set', () => {
    expect(parseVaultSettings('', app)).toEqual({ values: {}, ignored: [] })
    expect(parseVaultSettings('  \n', app)).toEqual({ values: {}, ignored: [] })
  })

  it('reads a file that is not an object as a problem', () => {
    expect(() => parseVaultSettings('[1]', app)).toThrow('should hold one object')
    expect(() => parseVaultSettings('{"inboxFolder": ', app)).toThrow()
  })

  it('tells an array or null from an object', () => {
    expect(parseVaultSettings('{"inboxFolder": []}', app)).toEqual({ values: {}, ignored: ['inboxFolder'] })
    expect(parseVaultSettings('{"favorites": null}', app)).toEqual({ values: {}, ignored: ['favorites'] })
  })
})

describe('layered', () => {
  it('lets the vault’s values win', () => {
    expect(layered(app, { inboxFolder: 'Inbox' })).toEqual({ ...app, inboxFolder: 'Inbox' })
  })

  it('is the app’s settings when the vault sets nothing', () => {
    expect(layered(app, {})).toEqual(app)
  })
})

describe('splitPatch', () => {
  it('sends a change to the vault when the vault already sets that key, and to the app otherwise', () => {
    expect(splitPatch({ inboxFolder: 'In', theme: 'light' }, { inboxFolder: 'Inbox' })).toEqual({
      app: { theme: 'light' },
      vault: { inboxFolder: 'In' }
    })
  })

  it('sends everything to the app when the vault sets nothing', () => {
    expect(splitPatch({ inboxFolder: 'In', theme: 'light' }, {})).toEqual({ app: { inboxFolder: 'In', theme: 'light' }, vault: {} })
  })

  it('always sends favourites to the vault: they name its notes, and in the app’s file they showed in every vault', () => {
    expect(splitPatch({ favorites: ['Plan.md'], theme: 'dark' }, {})).toEqual({ app: { theme: 'dark' }, vault: { favorites: ['Plan.md'] } })
  })
})

describe('settings layers, for any change', () => {
  it('reads back each change from the layered settings, whichever file it went to', () => {
    fc.assert(
      fc.property(fc.constantFrom('inboxFolder', 'theme'), fc.string(), fc.boolean(), (key, value, inVault) => {
        const vault: Record<string, unknown> = inVault ? { [key]: 'old' } : {}
        const { app: toApp, vault: toVault } = splitPatch({ [key]: value }, vault)
        const after = layered({ ...app, ...toApp }, { ...vault, ...toVault })
        expect(after[key as keyof typeof after]).toBe(value)
      })
    )
  })
})

describe('a vault’s look, its theme and snippets (decision 637)', () => {
  const rose = { activeTheme: 'Themes/Rose.css', cssSnippets: ['Snippets/wide.css'] }

  it('is the one chosen for that vault, and none for a vault that has none', () => {
    const looks = { '/notes': rose }
    expect(lookFor(looks, '/notes')).toEqual(rose)
    expect(lookFor(looks, '/other')).toEqual({ activeTheme: null, cssSnippets: [] })
  })

  it('reads a look edited by hand into the wrong kinds as none of those', () => {
    const looks = { '/notes': { activeTheme: 3, cssSnippets: 'wide.css' }, '/odd': 'Rose' } as never
    expect(lookFor(looks, '/notes')).toEqual({ activeTheme: null, cssSnippets: [] })
    expect(lookFor(looks, '/odd')).toEqual({ activeTheme: null, cssSnippets: [] })
    expect(lookFor({ '/notes': { cssSnippets: ['a.css', 4] } } as never, '/notes').cssSnippets).toEqual(['a.css'])
  })

  it('is never set by a vault’s own file, as a shared vault could restyle the prompt before code runs', () => {
    expect(VAULT_KEYS).not.toContain('activeTheme')
    expect(VAULT_KEYS).not.toContain('cssSnippets')
  })

  it('changes for one vault and leaves the others', () => {
    const looks = withLook({ '/other': rose }, '/notes', { activeTheme: 'Themes/Moss.css' })
    expect(looks).toEqual({ '/other': rose, '/notes': { activeTheme: 'Themes/Moss.css', cssSnippets: [] } })
    expect(withLook(looks, '/notes', { cssSnippets: ['a.css'] })['/notes']).toEqual({
      activeTheme: 'Themes/Moss.css',
      cssSnippets: ['a.css']
    })
  })

  it('is taken out of a change, which leaves the rest for the app and the vault', () => {
    expect(splitLook({ activeTheme: 'T.css', theme: 'dark' })).toEqual({
      look: { activeTheme: 'T.css' },
      rest: { theme: 'dark' }
    })
    expect(splitLook({ theme: 'dark' })).toEqual({ look: null, rest: { theme: 'dark' } })
  })

  it('kept app-wide before goes to the first vault opened since, so nobody’s theme vanishes', () => {
    const before = { activeTheme: 'Themes/Rose.css', cssSnippets: ['Snippets/wide.css'], vaultLooks: {} }
    const after = { activeTheme: null, cssSnippets: [], vaultLooks: { '/notes': rose } }
    expect(adoptOldLook(before, '/notes')).toEqual(after)
  })

  it('set app-wide by hand replaces the look of the vault that reads it', () => {
    const handSet = { activeTheme: 'Themes/Moss.css', cssSnippets: [], vaultLooks: { '/notes': rose } }
    const moss = { activeTheme: 'Themes/Moss.css', cssSnippets: [] }
    const after = { activeTheme: null, cssSnippets: [], vaultLooks: { '/notes': moss } }
    expect(adoptOldLook(handSet, '/notes')).toEqual(after)
  })

  it('kept app-wide is nothing to move when there is none', () => {
    expect(adoptOldLook({ activeTheme: null, cssSnippets: [], vaultLooks: { '/notes': rose } }, '/notes')).toBeNull()
  })
})
