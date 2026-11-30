import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { logEntry, remoteObjectText } from '../../src/main/control/log-text'
import recorded from './fixtures/cdp-console.json'

/** Messages recorded from Stone's own window: what Chromium really sends. */
const fixture = (name: keyof typeof recorded): [string, unknown] => [recorded[name].method, recorded[name].params]

describe('logEntry, on messages recorded from Stone', () => {
  it('names an error with no message, rather than printing a bare "Error"', () => {
    expect(logEntry(...fixture('startup rejection with an empty Error'))).toEqual({
      level: 'error',
      text: 'Uncaught (in promise) Error (no message) at file:///stone/out/renderer/index.html:1:1'
    })
  })

  it('prints a logged error with its stack', () => {
    expect(logEntry(...fixture('console.error(new Error("boom"))'))).toEqual({
      level: 'error',
      text: 'Error: boom\n    at <anonymous>:1:15'
    })
  })

  it('says whether an uncaught error was thrown or rejected', () => {
    expect(logEntry(...fixture('throw new Error("late") in a timer'))?.text).toBe('Uncaught Error: late\n    at <anonymous>:1:26')
    expect(logEntry(...fixture('Promise.reject(new Error("rejected"))'))?.text).toBe(
      'Uncaught (in promise) Error: rejected\n    at <anonymous>:1:16'
    )
  })

  it('shows what was thrown when it is not an Error, and where', () => {
    expect(logEntry(...fixture('throw "a string" in a timer'))?.text).toBe('Uncaught a string at <anonymous>:1:20')
    expect(logEntry(...fixture('Promise.reject({ code: 7 })'))?.text).toBe('Uncaught (in promise) {code: 7} at <anonymous>:1:9')
  })

  it('prints objects and arrays by their contents, and undefined as undefined', () => {
    expect(logEntry(...fixture('console.error("plain", {a: 1}, 3, undefined, null, [1, 2])'))?.text).toBe(
      'plain {a: 1} 3 undefined null [1, 2]'
    )
  })

  it('keeps the level of a warning', () => {
    expect(logEntry(...fixture('console.warn(new TypeError("typed"))'))).toEqual({
      level: 'warning',
      text: 'TypeError: typed\n    at <anonymous>:1:14'
    })
  })
})

describe('logEntry, on console calls', () => {
  const call = (type: string, ...args: unknown[]) => logEntry('Runtime.consoleAPICalled', { type, args })

  it('maps each console method to a level', () => {
    expect(call('log', { type: 'string', value: 'x' })?.level).toBe('log')
    expect(call('debug', { type: 'string', value: 'x' })?.level).toBe('log')
    expect(call('info', { type: 'string', value: 'x' })?.level).toBe('info')
    expect(call('warning', { type: 'string', value: 'x' })?.level).toBe('warning')
    expect(call('error', { type: 'string', value: 'x' })?.level).toBe('error')
    expect(call('assert', { type: 'string', value: 'x' })?.level).toBe('error')
  })

  it('prints an empty line for a call with no arguments', () => {
    expect(call('log')?.text).toBe('')
  })

  it('ignores messages that are not console output', () => {
    expect(logEntry('Input.dragIntercepted', { data: {} })).toBeNull()
  })

  it('reports an exception with nothing but its text', () => {
    expect(logEntry('Runtime.exceptionThrown', { exceptionDetails: { text: 'Uncaught', lineNumber: 4, columnNumber: 2, url: 'app.js' } })).toEqual({
      level: 'error',
      text: 'Uncaught at app.js:5:3'
    })
  })
})

describe('remoteObjectText', () => {
  it('prints numbers that JSON cannot carry from their spelling', () => {
    expect(remoteObjectText({ type: 'number', unserializableValue: 'NaN', description: 'NaN' })).toBe('NaN')
    expect(remoteObjectText({ type: 'bigint', unserializableValue: '12n', description: '12n' })).toBe('12n')
  })

  it('prints booleans and numbers as they read', () => {
    expect(remoteObjectText({ type: 'boolean', value: false })).toBe('false')
    expect(remoteObjectText({ type: 'number', value: 0 })).toBe('0')
  })

  it('quotes strings inside an object preview, and marks a cut-off preview', () => {
    const text = remoteObjectText({
      type: 'object',
      className: 'Object',
      description: 'Object',
      preview: {
        type: 'object',
        overflow: true,
        properties: [
          { name: 'name', type: 'string', value: 'Ada' },
          { name: 'nested', type: 'object', value: 'Object' }
        ]
      }
    })
    expect(text).toBe('{name: "Ada", nested: Object, …}')
  })

  it('prints an empty array and an empty object', () => {
    expect(remoteObjectText({ type: 'object', subtype: 'array', description: 'Array(0)', preview: { type: 'object', subtype: 'array', overflow: false, properties: [] } })).toBe('[]')
    expect(remoteObjectText({ type: 'object', description: 'Object', preview: { type: 'object', overflow: false, properties: [] } })).toBe('{}')
  })

  it('falls back to the description, then the type', () => {
    expect(remoteObjectText({ type: 'function', description: 'function f() {}' })).toBe('function f() {}')
    expect(remoteObjectText({ type: 'symbol' })).toBe('symbol')
  })

  it('names an error whose message is empty', () => {
    expect(remoteObjectText({ type: 'object', subtype: 'error', className: 'RangeError', description: 'RangeError' })).toBe('RangeError (no message)')
  })
})

describe('log text, for any input', () => {
  it('never throws, whatever the message holds', () => {
    fc.assert(
      fc.property(fc.constantFrom('Runtime.consoleAPICalled', 'Runtime.exceptionThrown', 'Other'), fc.anything(), (method, params) => {
        const entry = logEntry(method, params)
        if (entry) expect(typeof entry.text).toBe('string')
      })
    )
  })

  it('prints any logged string exactly', () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(logEntry('Runtime.consoleAPICalled', { type: 'log', args: [{ type: 'string', value: text }] })?.text).toBe(text)
      })
    )
  })

  it('prints any finite number as JavaScript does', () => {
    fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (n) => {
        expect(remoteObjectText({ type: 'number', value: n })).toBe(String(n))
      })
    )
  })

  it('joins any arguments with single spaces, in order', () => {
    fc.assert(
      fc.property(fc.array(fc.stringMatching(/^\S+$/), { maxLength: 6 }), (words) => {
        const args = words.map((value) => ({ type: 'string', value }))
        expect(logEntry('Runtime.consoleAPICalled', { type: 'log', args })?.text).toBe(words.join(' '))
      })
    )
  })
})

describe('log text, for messages missing their usual parts', () => {
  const preview = (properties: unknown, subtype?: string) =>
    remoteObjectText({ type: 'object', subtype, description: 'Object', preview: { type: 'object', overflow: false, properties } })

  it('prints preview entries that lack a value, a type or a name', () => {
    expect(preview([{ name: 's', type: 'string' }])).toBe('{s: ""}')
    expect(preview([{ name: 'f', type: 'function' }])).toBe('{f: function}')
    expect(preview([{ name: 'x' }])).toBe('{x: }')
    expect(preview([{ type: 'number', value: '1' }])).toBe('{: 1}')
    expect(preview([{ type: 'number', value: '1' }, 'junk'], 'array')).toBe('[1]')
  })

  it('prints a preview with no property list as empty', () => {
    expect(preview(undefined)).toBe('{}')
  })

  it('names an error by its class, or as Error, when it has no description', () => {
    expect(remoteObjectText({ type: 'object', subtype: 'error', className: 'TypeError' })).toBe('TypeError (no message)')
    expect(remoteObjectText({ type: 'object', subtype: 'error' })).toBe('Error (no message)')
  })

  it('prints nothing for something that is not a remote object at all', () => {
    expect(remoteObjectText(null)).toBe('')
    expect(remoteObjectText('text')).toBe('')
    expect(remoteObjectText({})).toBe('')
    expect(remoteObjectText({ type: 'string' })).toBe('')
  })

  it('places an exception at the start of an unnamed script when it has no position', () => {
    expect(logEntry('Runtime.exceptionThrown', { exceptionDetails: { text: 'Uncaught' } })?.text).toBe('Uncaught at <anonymous>:1:1')
  })
})
