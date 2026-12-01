import { describe, expect, it } from 'vitest'
import { chordEvents, keyEvents, parseChord, releaseEvents, typingStrokes, unescapeTyping } from '../../src/main/control/keys'

const META = 4
const SHIFT = 8
const ALT = 1
const CTRL = 2

describe('parseChord', () => {
  it('reads Mod as Command on macOS', () => {
    expect(parseChord('Mod+K', 'darwin')).toMatchObject({ key: 'k', code: 'KeyK', keyCode: 75, modifiers: META })
  })

  it('reads Mod as Control everywhere else', () => {
    expect(parseChord('Mod+K', 'linux').modifiers).toBe(CTRL)
  })

  it('gives a plain letter its text, so it types', () => {
    expect(parseChord('a', 'darwin')).toMatchObject({ key: 'a', text: 'a', modifiers: 0 })
  })

  it('types a capital letter under Shift', () => {
    expect(parseChord('Shift+A', 'darwin')).toMatchObject({ key: 'A', code: 'KeyA', text: 'A', modifiers: SHIFT })
  })

  it('gives a chord with Command or Control no text, since it types nothing', () => {
    expect(parseChord('Mod+K', 'darwin').text).toBeUndefined()
    expect(parseChord('Ctrl+K', 'linux').text).toBeUndefined()
  })

  it('accepts names in any case, and common aliases', () => {
    expect(parseChord('cmd+shift+p', 'darwin')).toMatchObject({ code: 'KeyP', modifiers: META | SHIFT })
    expect(parseChord('Option+ArrowLeft', 'darwin')).toMatchObject({ key: 'ArrowLeft', modifiers: ALT })
    expect(parseChord('Esc', 'darwin')).toMatchObject({ key: 'Escape', keyCode: 27 })
    expect(parseChord('Control+Space', 'linux')).toMatchObject({ key: ' ', code: 'Space', modifiers: CTRL })
  })

  it('reads a trailing plus as the plus key itself', () => {
    expect(parseChord('Mod++', 'darwin')).toMatchObject({ key: '+', code: 'Equal', modifiers: META })
  })

  it('sends Enter as a carriage return with the newline command on macOS', () => {
    expect(parseChord('Enter', 'darwin')).toMatchObject({ key: 'Enter', keyCode: 13, text: '\r', commands: ['insertNewline'] })
  })

  it('gives Backspace the delete-backward command on macOS, which Chromium needs to edit an input', () => {
    const stroke = parseChord('Backspace', 'darwin')
    expect(stroke.commands).toEqual(['deleteBackward'])
    expect(stroke.text).toBeUndefined()
  })

  it('maps Command chords to their macOS editing commands', () => {
    expect(parseChord('Mod+A', 'darwin').commands).toEqual(['selectAll'])
    expect(parseChord('Mod+V', 'darwin').commands).toEqual(['paste'])
    expect(parseChord('Shift+Mod+Z', 'darwin').commands).toEqual(['redo'])
    expect(parseChord('Shift+ArrowLeft', 'darwin').commands).toEqual(['moveLeftAndModifySelection'])
  })

  it('sends no editing commands off macOS', () => {
    expect(parseChord('Backspace', 'linux').commands).toBeUndefined()
  })

  it('refuses a key it does not know', () => {
    expect(() => parseChord('Mod+Banana', 'darwin')).toThrow(/Unknown key "Banana"/)
  })

  it('refuses a chord of modifiers alone', () => {
    expect(() => parseChord('Mod+Shift', 'darwin')).toThrow(/no key/)
  })
})

describe('keyEvents', () => {
  it('presses a key that types as keyDown, then releases it', () => {
    const [down, up] = keyEvents(parseChord('a', 'darwin'))
    expect(down).toMatchObject({ type: 'keyDown', key: 'a', text: 'a', unmodifiedText: 'a' })
    expect(up).toMatchObject({ type: 'keyUp', key: 'a' })
  })

  it('carries the macOS editing command on the press, not the release', () => {
    const [down, up] = keyEvents(parseChord('Backspace', 'darwin'))
    expect(down.commands).toEqual(['deleteBackward'])
    expect(up.commands).toBeUndefined()
  })

  it('sends no command on a press that has none', () => {
    expect(keyEvents(parseChord('a', 'darwin'))[0].commands).toBeUndefined()
  })

  it('presses a key that types nothing as rawKeyDown', () => {
    const [down] = keyEvents(parseChord('Mod+K', 'darwin'))
    expect(down).toMatchObject({ type: 'rawKeyDown', modifiers: META, windowsVirtualKeyCode: 75 })
  })
})

describe('chordEvents', () => {
  const summary = (events: { type: string; key: string; modifiers: number }[]): string[] =>
    events.map((e) => `${e.type === 'keyUp' ? 'up' : 'down'} ${e.key} ${e.modifiers}`)

  it('presses a plain key alone, holding nothing', () => {
    const { events, held } = chordEvents(parseChord('a', 'darwin'), 0, false)
    expect(summary(events)).toEqual(['down a 0', 'up a 0'])
    expect(held).toBe(0)
  })

  it('puts each modifier down before the key and up after it, last down first up, as a keyboard does', () => {
    const { events, held } = chordEvents(parseChord('Ctrl+Shift+Tab', 'darwin'), 0, false)
    expect(summary(events)).toEqual([
      `down Control ${CTRL}`,
      `down Shift ${CTRL | SHIFT}`,
      `down Tab ${CTRL | SHIFT}`,
      `up Tab ${CTRL | SHIFT}`,
      `up Shift ${CTRL}`,
      'up Control 0'
    ])
    expect(held).toBe(0)
  })

  it('sends modifier keys with their own codes, so a page can tell which went up', () => {
    const { events } = chordEvents(parseChord('Mod+Alt+K', 'darwin'), 0, false)
    expect(events[0]).toMatchObject({ type: 'rawKeyDown', key: 'Meta', code: 'MetaLeft', windowsVirtualKeyCode: 91 })
    expect(events[1]).toMatchObject({ type: 'rawKeyDown', key: 'Alt', code: 'AltLeft', windowsVirtualKeyCode: 18 })
    expect(events.at(-1)).toMatchObject({ type: 'keyUp', key: 'Meta', code: 'MetaLeft' })
    const ctrl = chordEvents(parseChord('Ctrl+Shift+K', 'linux'), 0, false).events
    expect(ctrl[0]).toMatchObject({ key: 'Control', code: 'ControlLeft', windowsVirtualKeyCode: 17 })
    expect(ctrl[1]).toMatchObject({ key: 'Shift', code: 'ShiftLeft', windowsVirtualKeyCode: 16 })
  })

  it('leaves the modifiers down when holding, and says which are held', () => {
    const { events, held } = chordEvents(parseChord('Ctrl+Tab', 'darwin'), 0, true)
    expect(summary(events)).toEqual([`down Control ${CTRL}`, `down Tab ${CTRL}`, `up Tab ${CTRL}`])
    expect(held).toBe(CTRL)
  })

  it('presses only the key while its modifiers are already held, and keeps them held', () => {
    const { events, held } = chordEvents(parseChord('Ctrl+Tab', 'darwin'), CTRL, false)
    expect(summary(events)).toEqual([`down Tab ${CTRL}`, `up Tab ${CTRL}`])
    expect(held).toBe(CTRL)
  })

  it('adds a held modifier to a chord pressed without it, and releases only its own', () => {
    const { events, held } = chordEvents(parseChord('Shift+Tab', 'darwin'), CTRL, false)
    expect(summary(events)).toEqual([
      `down Shift ${CTRL | SHIFT}`,
      `down Tab ${CTRL | SHIFT}`,
      `up Tab ${CTRL | SHIFT}`,
      `up Shift ${CTRL}`
    ])
    expect(held).toBe(CTRL)
  })

  it('types nothing while Command or Control is held, since that makes a shortcut', () => {
    const { events } = chordEvents(parseChord('a', 'darwin'), META, false)
    expect(events[0]).toMatchObject({ type: 'rawKeyDown', key: 'a', modifiers: META })
    expect(events[0].text).toBeUndefined()
    expect(chordEvents(parseChord('a', 'darwin'), SHIFT | ALT, false).events[0]).toMatchObject({ type: 'keyDown', text: 'a' })
  })
})

describe('releaseEvents', () => {
  it('lets go of every held modifier, last pressed first', () => {
    const events = releaseEvents(CTRL | SHIFT)
    expect(events.map((e) => `${e.type} ${e.key} ${e.modifiers}`)).toEqual([`keyUp Shift ${CTRL}`, 'keyUp Control 0'])
  })

  it('sends nothing when nothing is held', () => {
    expect(releaseEvents(0)).toEqual([])
  })
})

describe('typingStrokes', () => {
  it('types each character as its own key, with newlines as Enter', () => {
    const strokes = typingStrokes('a\nB', 'darwin')
    expect(strokes.map((s) => ('key' in s ? s.key : s.insertText))).toEqual(['a', 'Enter', 'B'])
    expect(strokes[2]).toMatchObject({ modifiers: SHIFT, text: 'B' })
  })

  it('types a space with the space bar', () => {
    expect(typingStrokes('a b', 'darwin')[1]).toMatchObject({ key: ' ', code: 'Space', text: ' ' })
  })

  it('types punctuation from the key that carries it', () => {
    expect(typingStrokes('[', 'darwin')[0]).toMatchObject({ code: 'BracketLeft', text: '[' })
    expect(typingStrokes('{', 'darwin')[0]).toMatchObject({ code: 'BracketLeft', text: '{', modifiers: SHIFT })
  })

  it('inserts a character no key carries, rather than inventing a key for it', () => {
    expect(typingStrokes('é', 'darwin')).toEqual([{ insertText: 'é' }])
  })
})

describe('function keys', () => {
  it('reads F1 to F12 with their key codes, and types nothing', () => {
    for (let n = 1; n <= 12; n++) {
      expect(parseChord(`F${n}`, 'darwin')).toMatchObject({ key: `F${n}`, code: `F${n}`, keyCode: 111 + n })
      expect(parseChord(`f${n}`, 'linux').text).toBeUndefined()
    }
  })

  it('refuses F0 and F13, which are not on the keyboard it models', () => {
    expect(() => parseChord('F0', 'darwin')).toThrow(/Unknown key/)
    expect(() => parseChord('F13', 'darwin')).toThrow(/Unknown key/)
  })
})

describe('named keys', () => {
  it('reads every arrow and paging key, including the short names', () => {
    const pairs: [string, string, number][] = [
      ['left', 'ArrowLeft', 37], ['up', 'ArrowUp', 38], ['right', 'ArrowRight', 39], ['down', 'ArrowDown', 40],
      ['Home', 'Home', 36], ['End', 'End', 35], ['PageUp', 'PageUp', 33], ['PageDown', 'PageDown', 34],
      ['Tab', 'Tab', 9], ['Delete', 'Delete', 46], ['Return', 'Enter', 13]
    ]
    for (const [name, key, keyCode] of pairs) expect(parseChord(name, 'darwin')).toMatchObject({ key, keyCode })
  })

  it('reads Super and Opt as Command and Option', () => {
    expect(parseChord('Super+A', 'linux').modifiers).toBe(META)
    expect(parseChord('Opt+A', 'darwin').modifiers).toBe(ALT)
  })

  it('names Control in macOS editing chords, which match no command', () => {
    expect(parseChord('Ctrl+ArrowLeft', 'darwin').commands).toBeUndefined()
  })
})

describe('names that only exist on every JavaScript object', () => {
  it.each(['constructor', 'toString', '__proto__', 'hasOwnProperty', 'valueOf'])(
    'refuses "%s" as a key or a modifier',
    (name) => {
      expect(() => parseChord(name, 'darwin')).toThrow(`Unknown key "${name}"`)
      expect(() => parseChord(`Shift+${name}`, 'darwin')).toThrow(`Unknown key "${name}"`)
      expect(() => parseChord(`${name}+A`, 'darwin')).toThrow(`Unknown modifier "${name}"`)
    }
  )
})

describe('chords with more than one key', () => {
  it('refuses them, rather than silently pressing the last key', () => {
    expect(() => parseChord('A+B', 'darwin')).toThrow('Unknown modifier "A" in "A+B"')
    expect(() => parseChord('Mod+K+Enter', 'darwin')).toThrow('Unknown modifier "K"')
  })

  it('still reads a trailing plus as the plus key', () => {
    expect(parseChord('Shift++', 'darwin')).toMatchObject({ key: '+', modifiers: SHIFT })
    expect(parseChord('+', 'darwin')).toMatchObject({ key: '+', modifiers: 0 })
  })

  it('refuses an empty chord', () => {
    expect(() => parseChord('', 'darwin')).toThrow(/no key/)
    expect(() => parseChord('  ', 'darwin')).toThrow(/no key/)
  })
})

describe('unescapeTyping', () => {
  it('turns a typed backslash-n into a newline and backslash-t into a tab', () => {
    expect(unescapeTyping('Clients\\n')).toBe('Clients\n')
    expect(unescapeTyping('a\\tb\\nc')).toBe('a\tb\nc')
  })

  it('reads a doubled backslash as one backslash, so \\\\n stays a backslash and an n', () => {
    expect(unescapeTyping('C:\\\\new')).toBe('C:\\new')
    expect(unescapeTyping('\\\\n')).toBe('\\n')
  })

  it('leaves any other backslash alone', () => {
    expect(unescapeTyping('\\x \\d+ \\')).toBe('\\x \\d+ \\')
  })

  it('leaves real newlines and text without backslashes unchanged', () => {
    expect(unescapeTyping('one\ntwo')).toBe('one\ntwo')
    expect(unescapeTyping('')).toBe('')
  })

  it('types the result: a typed backslash-n presses Enter', () => {
    const keys = typingStrokes(unescapeTyping('a\\nb'), 'darwin').map((s) => ('key' in s ? s.key : s.insertText))
    expect(keys).toEqual(['a', 'Enter', 'b'])
  })

  it('types a tab as the Tab key', () => {
    expect(typingStrokes('\t', 'linux')).toEqual([parseChord('Tab', 'linux')])
  })
})
