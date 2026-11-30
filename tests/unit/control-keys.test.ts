import { describe, expect, it } from 'vitest'
import { keyEvents, parseChord, typingStrokes } from '../../src/main/control/keys'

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

  it('presses a key that types nothing as rawKeyDown', () => {
    const [down] = keyEvents(parseChord('Mod+K', 'darwin'))
    expect(down).toMatchObject({ type: 'rawKeyDown', modifiers: META, windowsVirtualKeyCode: 75 })
  })
})

describe('typingStrokes', () => {
  it('types each character as its own key, with newlines as Enter', () => {
    const strokes = typingStrokes('a\nB', 'darwin')
    expect(strokes.map((s) => ('key' in s ? s.key : s.insertText))).toEqual(['a', 'Enter', 'B'])
    expect(strokes[2]).toMatchObject({ modifiers: SHIFT, text: 'B' })
  })

  it('types punctuation from the key that carries it', () => {
    expect(typingStrokes('[', 'darwin')[0]).toMatchObject({ code: 'BracketLeft', text: '[' })
    expect(typingStrokes('{', 'darwin')[0]).toMatchObject({ code: 'BracketLeft', text: '{', modifiers: SHIFT })
  })

  it('inserts a character no key carries, rather than inventing a key for it', () => {
    expect(typingStrokes('é', 'darwin')).toEqual([{ insertText: 'é' }])
  })
})
