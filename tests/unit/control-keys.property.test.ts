import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { chordEvents, keyEvents, parseChord, releaseEvents, typingStrokes, unescapeTyping } from '../../src/main/control/keys'

const MODIFIERS = [
  ['Shift', 8],
  ['Alt', 1],
  ['Option', 1],
  ['Ctrl', 2],
  ['Control', 2],
  ['Cmd', 4],
  ['Meta', 4]
] as const

const printable = fc.integer({ min: 0x20, max: 0x7e }).map((code) => String.fromCharCode(code))
const platform = fc.constantFrom<NodeJS.Platform>('darwin', 'linux', 'win32')
const letter = fc.integer({ min: 0, max: 25 }).map((i) => String.fromCharCode(97 + i))

/** Mix the case of a word at random, since chords are read without regard to case. */
const anyCase = (word: string): fc.Arbitrary<string> =>
  fc.array(fc.boolean(), { minLength: word.length, maxLength: word.length }).map((upper) =>
    [...word].map((ch, i) => (upper[i] ? ch.toUpperCase() : ch.toLowerCase())).join('')
  )

describe('typing, for any printable character', () => {
  it('produces exactly one stroke that types that character', () => {
    fc.assert(
      fc.property(printable, platform, (char, os) => {
        const strokes = typingStrokes(char, os)
        expect(strokes).toHaveLength(1)
        const [stroke] = strokes
        expect('insertText' in stroke ? stroke.insertText : stroke.text).toBe(char)
      })
    )
  })

  it('keeps the order and count of any text, one stroke per character', () => {
    fc.assert(
      fc.property(fc.array(printable, { maxLength: 40 }).map((cs) => cs.join('')), platform, (text, os) => {
        const typed = typingStrokes(text, os).map((s) => ('insertText' in s ? s.insertText : s.text))
        expect(typed.join('')).toBe(text)
      })
    )
  })

  it('inserts any character outside the keyboard rather than inventing a key', () => {
    const foreign = fc.integer({ min: 0xa1, max: 0x2fff }).map((code) => String.fromCharCode(code))
    fc.assert(
      fc.property(foreign, (char) => {
        expect(typingStrokes(char, 'darwin')).toEqual([{ insertText: char }])
      })
    )
  })
})

describe('chords, for any set of modifiers in any order and case', () => {
  it('combine the modifiers named, whatever the order or case', () => {
    fc.assert(
      fc.property(
        fc.subarray([...MODIFIERS], { minLength: 0 }).chain((mods) =>
          fc.tuple(fc.shuffledSubarray(mods, { minLength: mods.length, maxLength: mods.length }), letter, platform)
        ),
        ([mods, key, os]) => {
          const words = mods.map(([name]) => name)
          const chord = [...words, key].join('+')
          const expected = mods.reduce((bits, [, bit]) => bits | bit, 0)
          expect(parseChord(chord, os).modifiers).toBe(expected)
          expect(parseChord(chord.toUpperCase(), os).modifiers).toBe(expected)
        }
      )
    )
  })

  it('read Mod as Command on macOS and Control elsewhere', () => {
    fc.assert(
      fc.property(anyCase('mod'), letter, platform, (mod, key, os) => {
        expect(parseChord(`${mod}+${key}`, os).modifiers).toBe(os === 'darwin' ? 4 : 2)
      })
    )
  })

  it('press and release the same key, with the same modifiers', () => {
    const named = fc.constantFrom('Enter', 'Escape', 'Tab', 'Backspace', 'ArrowUp', 'Home', 'F5', 'Space', '/', '[', '=')
    fc.assert(
      fc.property(fc.oneof(named, letter), fc.subarray(['Shift', 'Alt', 'Ctrl', 'Cmd']), platform, (key, mods, os) => {
        const stroke = parseChord([...mods, key].join('+'), os)
        const [down, up] = keyEvents(stroke)
        expect(keyEvents(stroke)).toHaveLength(2)
        expect(down.type).toBe(stroke.text === undefined ? 'rawKeyDown' : 'keyDown')
        expect(up.type).toBe('keyUp')
        for (const event of [down, up]) {
          expect(event).toMatchObject({ key: stroke.key, code: stroke.code, modifiers: stroke.modifiers })
        }
        expect(up.text).toBeUndefined()
      })
    )
  })

  it('never type anything while Command or Control is held', () => {
    fc.assert(
      fc.property(fc.constantFrom('Cmd', 'Ctrl', 'Mod'), fc.oneof(letter, fc.constantFrom('1', '/', 'Space', 'Enter')), platform, (mod, key, os) => {
        expect(parseChord(`${mod}+${key}`, os).text).toBeUndefined()
      })
    )
  })

  it('refuse any key name that is not a key', () => {
    const known = /^(?:[a-z]|f(?:[1-9]|1[0-2])|enter|return|tab|escape|esc|backspace|delete|space|arrow(?:left|right|up|down)|left|right|up|down|home|end|pageup|pagedown|mod|cmd|command|meta|super|ctrl|control|alt|option|opt|shift)$/i
    const name = fc.string({ minLength: 2, maxLength: 12 }).filter((s) => /^[A-Za-z0-9]+$/.test(s) && !known.test(s))
    fc.assert(
      fc.property(name, (key) => {
        expect(() => parseChord(`Shift+${key}`, 'darwin')).toThrow(/Unknown key/)
      })
    )
  })
})

/** How a person would write text on a command line, under the rules unescapeTyping reads. */
const escapeForTyping = (text: string): string =>
  text.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\t/g, '\\t')

const anyText = fc.string({ unit: fc.constantFrom('a', 'n', 't', '\\', '\n', '\t', ' ', 'é', 'x'), maxLength: 40 })

describe('unescapeTyping, for any text', () => {
  it('gives back exactly the text that was escaped', () => {
    fc.assert(
      fc.property(fc.oneof(anyText, fc.string()), (text) => {
        expect(unescapeTyping(escapeForTyping(text))).toBe(text)
      })
    )
  })

  it('changes nothing in text without a backslash', () => {
    fc.assert(
      fc.property(fc.string().filter((s) => !s.includes('\\')), (text) => {
        expect(unescapeTyping(text)).toBe(text)
      })
    )
  })

  it('never makes text longer', () => {
    fc.assert(
      fc.property(anyText, (text) => {
        expect(unescapeTyping(text).length).toBeLessThanOrEqual(text.length)
      })
    )
  })
})

describe('pressing and holding, for any chords and any holding', () => {
  const MODIFIER_KEY_NAMES = ['Control', 'Shift', 'Alt', 'Meta']
  const chord = fc
    .tuple(fc.subarray(['Ctrl', 'Shift', 'Alt', 'Meta']), fc.constantFrom('Tab', 'a', 'K', 'Enter', 'ArrowUp', '1'))
    .map(([mods, key]) => [...mods, key].join('+'))

  it('never releases a key that is not down, and ends with exactly the held modifiers down', () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(chord, fc.boolean()), { maxLength: 8 }), platform, (presses, os) => {
        const down = new Set<string>()
        let held = 0
        const replay = (events: { type: string; key: string }[]): void => {
          for (const event of events) {
            if (event.type === 'keyUp') {
              expect(down.has(event.key)).toBe(true)
              down.delete(event.key)
            } else {
              expect(down.has(event.key)).toBe(false)
              down.add(event.key)
            }
          }
        }
        for (const [name, hold] of presses) {
          const result = chordEvents(parseChord(name, os), held, hold)
          replay(result.events)
          held = result.held
          // Only modifiers stay down between presses, and only held ones.
          expect([...down].every((key) => MODIFIER_KEY_NAMES.includes(key))).toBe(true)
          expect(down.size).toBe([1, 2, 4, 8].filter((bit) => held & bit).length)
        }
        replay(releaseEvents(held))
        expect(down.size).toBe(0)
      })
    )
  })

  it('gives the key itself every modifier that is down when it is pressed', () => {
    fc.assert(
      fc.property(chord, fc.integer({ min: 0, max: 15 }), fc.boolean(), platform, (name, held, hold, os) => {
        const stroke = parseChord(name, os)
        const { events } = chordEvents(stroke, held, hold)
        const press = events.find((e) => e.key === stroke.key && e.type !== 'keyUp')!
        expect(press.modifiers).toBe(stroke.modifiers | held)
      })
    )
  })
})
