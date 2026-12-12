import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { errorPosition, readSettingsText, repairJson } from '../../src/main/settings-file'

const DEFAULTS = {
  theme: 'system',
  editorFontSize: 16,
  vimMode: false,
  keybindings: {} as Record<string, string[]>,
  favorites: [] as string[],
  activeTheme: null as string | null
}

describe('readSettingsText, on a good file', () => {
  it('keeps every setting written, and fills in the rest', () => {
    const { settings, problem } = readSettingsText('{"editorFontSize": 20, "favorites": ["a.md"]}', DEFAULTS)
    expect(settings).toEqual({ ...DEFAULTS, editorFontSize: 20, favorites: ['a.md'] })
    expect(problem).toBeNull()
  })

  it('reads an empty file as no settings yet', () => {
    expect(readSettingsText('  \n', DEFAULTS)).toEqual({ settings: DEFAULTS, problem: null })
  })

  it('accepts any value for a setting whose default is null', () => {
    expect(readSettingsText('{"activeTheme": "Nord"}', DEFAULTS).settings.activeTheme).toBe('Nord')
  })

  it('keeps settings it does not know, so a newer version loses nothing', () => {
    expect(readSettingsText('{"future": 1}', DEFAULTS).settings).toMatchObject({ future: 1 })
  })
})

describe('readSettingsText, on a file with a typo', () => {
  it('reads around a stray comma, keeps every setting, and says where the typo is', () => {
    const raw = '{\n  "vimMode": false,,\n  "editorFontSize": 20,\n  "keybindings": {"view-trash": ["Mod+Shift+T"]}\n}'
    const { settings, problem } = readSettingsText(raw, DEFAULTS)
    expect(settings).toEqual({ ...DEFAULTS, editorFontSize: 20, keybindings: { 'view-trash': ['Mod+Shift+T'] } })
    expect(problem).toMatchObject({ line: 2, column: 20, writable: true })
    expect(problem!.message).toMatch(/settings\.json has an error at line 2, column 20/)
  })

  it('reads around comments and trailing commas', () => {
    const raw = '{\n  // bigger text\n  "editorFontSize": 18, /* for now */\n  "favorites": ["a.md",],\n}'
    const { settings, problem } = readSettingsText(raw, DEFAULTS)
    expect(settings).toMatchObject({ editorFontSize: 18, favorites: ['a.md'] })
    expect(problem?.writable).toBe(true)
  })

  it('reads around a stray comma before or after the settings, and keeps every one (decision 347)', () => {
    for (const raw of ['{\n  "editorFontSize": 18\n},\n', ',{"editorFontSize": 18}']) {
      const { settings, problem } = readSettingsText(raw, DEFAULTS)
      expect(settings).toEqual({ ...DEFAULTS, editorFontSize: 18 })
      expect(problem === null || problem.writable).toBe(true)
    }
  })

  it('uses the defaults and will not overwrite a file it cannot read at all', () => {
    const { settings, problem } = readSettingsText('{\n  "editorFontSize": 20\n', DEFAULTS)
    expect(settings).toEqual(DEFAULTS)
    expect(problem).toMatchObject({ writable: false, line: 3, column: 1 })
    expect(problem!.message).toMatch(/won't change the file until it is fixed/)
  })

  it('refuses a file that holds something other than an object', () => {
    for (const raw of ['[1, 2]', '42', 'null', '"text"']) {
      const { settings, problem } = readSettingsText(raw, DEFAULTS)
      expect(settings).toEqual(DEFAULTS)
      expect(problem).toMatchObject({ writable: false, line: null, column: null })
    }
  })
})

describe('readSettingsText, on values of the wrong type', () => {
  it('drops each wrong value alone, keeps the rest, and names what it dropped', () => {
    const raw = '{"editorFontSize": "big", "vimMode": true, "keybindings": [], "favorites": {"a": 1}}'
    const { settings, problem } = readSettingsText(raw, DEFAULTS)
    expect(settings).toEqual({ ...DEFAULTS, vimMode: true })
    expect(problem).toMatchObject({ writable: true, dropped: ['editorFontSize', 'keybindings', 'favorites'] })
    expect(problem!.message).toMatch(/editorFontSize, keybindings, favorites/)
  })

  it('drops a null where a value is needed', () => {
    expect(readSettingsText('{"editorFontSize": null}', DEFAULTS).problem?.dropped).toEqual(['editorFontSize'])
  })
})

describe('errorPosition', () => {
  it('reads the line and column the parser names', () => {
    expect(errorPosition('', new SyntaxError('Unexpected token in JSON at position 4 (line 2 column 3)'))).toEqual({ line: 2, column: 3 })
  })

  it('works them out from a bare position, as older engines report it', () => {
    expect(errorPosition('{\n  "a": ,\n}', new SyntaxError('Unexpected token , in JSON at position 9'))).toEqual({ line: 2, column: 8 })
  })

  it('has no position for an error that names none, or is not an error', () => {
    expect(errorPosition('{', new SyntaxError('Unexpected end of JSON input'))).toBeNull()
    expect(errorPosition('{', 'not an error')).toBeNull()
  })
})

describe('repairJson', () => {
  it('removes stray, leading and trailing commas', () => {
    expect(repairJson('{"a": 1,, "b": [,1, 2,],}')).toBe('{"a": 1, "b": [1, 2]}')
  })

  it('removes a comma before or after everything else (decision 347)', () => {
    expect(repairJson(',{"a": 1},\n')).toBe('{"a": 1}\n')
  })

  it('removes a line comment that ends the file', () => {
    expect(repairJson('{"a": 1} // end')).toBe('{"a": 1} ')
  })

  it('removes line and block comments', () => {
    expect(repairJson('{"a": 1 // one\n, /* two */ "b": 2}')).toBe('{"a": 1 \n,  "b": 2}')
  })

  it('leaves commas, slashes and quotes inside strings alone', () => {
    const text = '{"url": "http://x.y/,,", "q": "say \\"hi\\" /* not a comment */"}'
    expect(repairJson(text)).toBe(text)
  })

  it('leaves an unclosed comment and string to the parser to report', () => {
    expect(repairJson('{"a": 1 /* open')).toBe('{"a": 1 ')
    expect(repairJson('{"a": "open')).toBe('{"a": "open')
  })
})

const settingsLike = fc.record(
  {
    theme: fc.string(),
    editorFontSize: fc.integer({ min: 8, max: 40 }),
    vimMode: fc.boolean(),
    keybindings: fc.dictionary(fc.string({ minLength: 1 }), fc.array(fc.string())),
    favorites: fc.array(fc.string())
  },
  { requiredKeys: [] }
)

describe('readSettingsText, for any settings', () => {
  it('reads back exactly what was written', () => {
    fc.assert(
      fc.property(settingsLike, (written) => {
        expect(readSettingsText(JSON.stringify(written, null, 2), DEFAULTS)).toEqual({ settings: { ...DEFAULTS, ...written }, problem: null })
      })
    )
  })

  it('keeps every setting through a stray comma or a comment between any two of them', () => {
    fc.assert(
      fc.property(settingsLike, fc.nat(), fc.constantFrom(',', '// note\n', '/* note */'), (written, at, junk) => {
        const lines = JSON.stringify(written, null, 2).split('\n')
        const where = 1 + (at % Math.max(1, lines.length - 1))
        lines.splice(where, 0, junk)
        const { settings, problem } = readSettingsText(lines.join('\n'), DEFAULTS)
        expect(settings).toEqual({ ...DEFAULTS, ...written })
        expect(problem === null || problem.writable).toBe(true)
      })
    )
  })

  it('never throws, and always gives every setting a value of the right kind', () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json(), settingsLike.map((s) => JSON.stringify(s).slice(0, -1))), (raw) => {
        const { settings } = readSettingsText(raw, DEFAULTS)
        expect(typeof settings.theme).toBe('string')
        expect(typeof settings.editorFontSize).toBe('number')
        expect(typeof settings.vimMode).toBe('boolean')
        expect(Array.isArray(settings.favorites)).toBe(true)
        expect(typeof settings.keybindings === 'object' && !Array.isArray(settings.keybindings)).toBe(true)
      })
    )
  })
})
