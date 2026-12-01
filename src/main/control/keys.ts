/**
 * Chords and text turned into the key events Chromium's input domain takes.
 *
 * Pure, so it can be tested without a window. The macOS editing commands are
 * needed because on a Mac the browser does not edit a text field from the key
 * alone: the OS turns Backspace into `deleteBackward:` and Chromium waits for
 * that, so a synthetic Backspace without it deletes nothing.
 */

export interface KeyStroke {
  key: string
  code: string
  keyCode: number
  modifiers: number
  text?: string
  commands?: string[]
}

export interface CdpKeyEvent {
  type: 'keyDown' | 'rawKeyDown' | 'keyUp'
  key: string
  code: string
  windowsVirtualKeyCode: number
  modifiers: number
  text?: string
  unmodifiedText?: string
  commands?: string[]
}

const ALT = 1
const CTRL = 2
const META = 4
const SHIFT = 8

const MODIFIER_NAMES: Record<string, number | 'mod'> = {
  mod: 'mod',
  cmd: META,
  command: META,
  meta: META,
  super: META,
  ctrl: CTRL,
  control: CTRL,
  alt: ALT,
  option: ALT,
  opt: ALT,
  shift: SHIFT
}

interface KeyInfo {
  key: string
  code: string
  keyCode: number
  text?: string
}

const NAMED: Record<string, KeyInfo> = {
  enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  return: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  esc: { key: 'Escape', code: 'Escape', keyCode: 27 },
  backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  arrowleft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  arrowup: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  arrowright: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  arrowdown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  left: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  up: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  right: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  down: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  home: { key: 'Home', code: 'Home', keyCode: 36 },
  end: { key: 'End', code: 'End', keyCode: 35 },
  pageup: { key: 'PageUp', code: 'PageUp', keyCode: 33 },
  pagedown: { key: 'PageDown', code: 'PageDown', keyCode: 34 }
}

/** Each punctuation key, with what it types plain and under Shift. */
const PUNCTUATION: [code: string, keyCode: number, plain: string, shifted: string][] = [
  ['Minus', 189, '-', '_'],
  ['Equal', 187, '=', '+'],
  ['BracketLeft', 219, '[', '{'],
  ['BracketRight', 221, ']', '}'],
  ['Backslash', 220, '\\', '|'],
  ['Semicolon', 186, ';', ':'],
  ['Quote', 222, "'", '"'],
  ['Comma', 188, ',', '<'],
  ['Period', 190, '.', '>'],
  ['Slash', 191, '/', '?'],
  ['Backquote', 192, '`', '~'],
  ['Digit1', 49, '1', '!'],
  ['Digit2', 50, '2', '@'],
  ['Digit3', 51, '3', '#'],
  ['Digit4', 52, '4', '$'],
  ['Digit5', 53, '5', '%'],
  ['Digit6', 54, '6', '^'],
  ['Digit7', 55, '7', '&'],
  ['Digit8', 56, '8', '*'],
  ['Digit9', 57, '9', '('],
  ['Digit0', 48, '0', ')']
]

/** Keyed by modifiers in the order Shift, Ctrl, Alt, Meta, then the key code. */
const MAC_COMMANDS: Record<string, string> = {
  Backspace: 'deleteBackward',
  Delete: 'deleteForward',
  Enter: 'insertNewline',
  Escape: 'cancelOperation',
  ArrowUp: 'moveUp',
  ArrowDown: 'moveDown',
  ArrowLeft: 'moveLeft',
  ArrowRight: 'moveRight',
  'Shift+ArrowUp': 'moveUpAndModifySelection',
  'Shift+ArrowDown': 'moveDownAndModifySelection',
  'Shift+ArrowLeft': 'moveLeftAndModifySelection',
  'Shift+ArrowRight': 'moveRightAndModifySelection',
  'Alt+Backspace': 'deleteWordBackward',
  'Alt+ArrowLeft': 'moveWordLeft',
  'Alt+ArrowRight': 'moveWordRight',
  'Shift+Alt+ArrowLeft': 'moveWordLeftAndModifySelection',
  'Shift+Alt+ArrowRight': 'moveWordRightAndModifySelection',
  'Meta+Backspace': 'deleteToBeginningOfLine',
  'Meta+ArrowLeft': 'moveToLeftEndOfLine',
  'Meta+ArrowRight': 'moveToRightEndOfLine',
  'Meta+ArrowUp': 'moveToBeginningOfDocument',
  'Meta+ArrowDown': 'moveToEndOfDocument',
  'Shift+Meta+ArrowLeft': 'moveToLeftEndOfLineAndModifySelection',
  'Shift+Meta+ArrowRight': 'moveToRightEndOfLineAndModifySelection',
  'Shift+Meta+ArrowUp': 'moveToBeginningOfDocumentAndModifySelection',
  'Shift+Meta+ArrowDown': 'moveToEndOfDocumentAndModifySelection',
  'Meta+KeyA': 'selectAll',
  'Meta+KeyC': 'copy',
  'Meta+KeyX': 'cut',
  'Meta+KeyV': 'paste',
  'Meta+KeyZ': 'undo',
  'Shift+Meta+KeyZ': 'redo'
}

function keyInfo(name: string, shifted: boolean): KeyInfo | null {
  const named = lookup(NAMED, name.toLowerCase())
  if (named) return named

  if (/^[a-z]$/i.test(name)) {
    const upper = name.toUpperCase()
    const key = shifted ? upper : name.toLowerCase()
    return { key, code: `Key${upper}`, keyCode: upper.charCodeAt(0), text: key }
  }

  if (/^f([1-9]|1[0-2])$/i.test(name)) {
    const n = Number(name.slice(1))
    return { key: `F${n}`, code: `F${n}`, keyCode: 111 + n }
  }

  for (const [code, keyCode, plain, shiftedChar] of PUNCTUATION) {
    if (name === plain || name === shiftedChar) {
      const key = name === shiftedChar || shifted ? shiftedChar : plain
      return { key, code, keyCode, text: key }
    }
  }
  return null
}

function commandKey(modifiers: number, code: string): string {
  const parts: string[] = []
  if (modifiers & SHIFT) parts.push('Shift')
  if (modifiers & CTRL) parts.push('Ctrl')
  if (modifiers & ALT) parts.push('Alt')
  if (modifiers & META) parts.push('Meta')
  return [...parts, code].join('+')
}

/** A table entry, ignoring names such as `constructor` that every object inherits. */
function lookup<T>(table: Record<string, T>, name: string): T | undefined {
  return Object.hasOwn(table, name) ? table[name] : undefined
}

/** Split a chord into its parts, reading a trailing `+` as the plus key itself. */
function chordParts(chord: string): string[] {
  const trimmed = chord.trim()
  if (trimmed === '+') return ['+']
  const parts = trimmed.endsWith('++') ? [...trimmed.slice(0, -2).split('+'), '+'] : trimmed.split('+')
  return parts.map((part) => part.trim()).filter(Boolean)
}

/** Read a chord such as `Mod+Shift+K`, `Enter` or `Mod++`. Modifiers come first, then one key. */
export function parseChord(chord: string, platform: NodeJS.Platform): KeyStroke {
  const parts = chordParts(chord)
  let modifiers = 0
  let keyName: string | null = null

  parts.forEach((part, index) => {
    const modifier = lookup(MODIFIER_NAMES, part.toLowerCase())
    if (modifier !== undefined) {
      modifiers |= modifier === 'mod' ? (platform === 'darwin' ? META : CTRL) : modifier
    } else if (index === parts.length - 1) {
      keyName = part
    } else {
      throw new Error(`Unknown modifier "${part}" in "${chord}"`)
    }
  })
  if (keyName === null) throw new Error(`The chord "${chord}" has no key, only modifiers`)

  const info = keyInfo(keyName, Boolean(modifiers & SHIFT))
  if (!info) throw new Error(`Unknown key "${keyName}" in "${chord}"`)

  const stroke: KeyStroke = { key: info.key, code: info.code, keyCode: info.keyCode, modifiers }
  // A chord with Command or Control is a shortcut, and shortcuts type nothing.
  if (info.text !== undefined && !(modifiers & (META | CTRL))) stroke.text = info.text

  if (platform === 'darwin') {
    const command = lookup(MAC_COMMANDS, commandKey(modifiers, info.code))
    if (command) stroke.commands = [command]
  }
  return stroke
}

/** The press and release for one stroke. */
export function keyEvents(stroke: KeyStroke): CdpKeyEvent[] {
  const base = {
    key: stroke.key,
    code: stroke.code,
    windowsVirtualKeyCode: stroke.keyCode,
    modifiers: stroke.modifiers
  }
  const down: CdpKeyEvent =
    stroke.text === undefined
      ? { ...base, type: 'rawKeyDown' }
      : { ...base, type: 'keyDown', text: stroke.text, unmodifiedText: stroke.text }
  if (stroke.commands) down.commands = stroke.commands
  return [down, { ...base, type: 'keyUp' }]
}

/** The modifier keys, in the order a hand puts them down. */
const MODIFIER_KEYS = [
  { bit: META, key: 'Meta', code: 'MetaLeft', keyCode: 91 },
  { bit: CTRL, key: 'Control', code: 'ControlLeft', keyCode: 17 },
  { bit: ALT, key: 'Alt', code: 'AltLeft', keyCode: 18 },
  { bit: SHIFT, key: 'Shift', code: 'ShiftLeft', keyCode: 16 }
]

function modifierEvent(type: 'rawKeyDown' | 'keyUp', modifier: (typeof MODIFIER_KEYS)[number], modifiers: number): CdpKeyEvent {
  return { type, key: modifier.key, code: modifier.code, windowsVirtualKeyCode: modifier.keyCode, modifiers }
}

/**
 * A chord pressed as a keyboard sends it: each modifier not already down goes
 * down first and comes up after the key, last down first up. A page that acts
 * when Control is let go, as a tab switcher does, needs those events. With
 * `hold`, the chord's modifiers stay down for the presses that follow.
 */
export function chordEvents(stroke: KeyStroke, held: number, hold: boolean): { events: CdpKeyEvent[]; held: number } {
  const pressed = MODIFIER_KEYS.filter((m) => stroke.modifiers & m.bit && !(held & m.bit))
  const events: CdpKeyEvent[] = []
  let down = held
  for (const modifier of pressed) {
    down |= modifier.bit
    events.push(modifierEvent('rawKeyDown', modifier, down))
  }
  const key: KeyStroke = { ...stroke, modifiers: down }
  if (down & (META | CTRL)) delete key.text
  events.push(...keyEvents(key))
  if (hold) return { events, held: down }
  for (const modifier of pressed.reverse()) {
    down &= ~modifier.bit
    events.push(modifierEvent('keyUp', modifier, down))
  }
  return { events, held }
}

/** Let go of every held modifier, last pressed first. */
export function releaseEvents(held: number): CdpKeyEvent[] {
  let down = held
  return MODIFIER_KEYS.filter((m) => held & m.bit)
    .reverse()
    .map((modifier) => {
      down &= ~modifier.bit
      return modifierEvent('keyUp', modifier, down)
    })
}

/** Text as the keys a person would press, falling back to insertion for what no key types. */
export function typingStrokes(text: string, platform: NodeJS.Platform): (KeyStroke | { insertText: string })[] {
  return [...text].map((char) => {
    if (char === '\n') return parseChord('Enter', platform)
    if (char === '\t') return parseChord('Tab', platform)
    if (char === ' ') return parseChord('Space', platform)
    const info = keyInfo(char, false)
    if (!info) return { insertText: char }
    const shifted = /^[A-Z]$/.test(char) || PUNCTUATION.some(([, , , shiftedChar]) => shiftedChar === char)
    return {
      key: char,
      code: info.code,
      keyCode: info.keyCode,
      modifiers: shifted ? SHIFT : 0,
      text: char
    }
  })
}

/**
 * Read `\n` and `\t` typed on a command line as Enter and Tab, and `\\` as one
 * backslash. Any other backslash is kept, so paths and patterns type as written.
 */
export function unescapeTyping(text: string): string {
  return text.replace(/\\([\\nt])/g, (_, char: string) => (char === 'n' ? '\n' : char === 't' ? '\t' : '\\'))
}
