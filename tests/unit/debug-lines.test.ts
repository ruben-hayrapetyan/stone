import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { adapterCommand, launchArguments, pausedFrame, toFileLine, toNoteLine, variableRows } from '../../src/shared/debug-lines'

// A block whose opening fence is the note's line 4 (counted from 0) and whose closing fence is line 8.
const BLOCK = { start: 4, end: 8, lang: 'python', body: 'a = 1\nb = 2\nprint(a + b)' }

describe('lines in a block and lines in the file the debugger runs', () => {
  it('number the block’s first line as the file’s line 1', () => {
    expect(toFileLine(BLOCK, 5)).toBe(1)
    expect(toFileLine(BLOCK, 7)).toBe(3)
    expect(toNoteLine(BLOCK, 1)).toBe(5)
    expect(toNoteLine(BLOCK, 3)).toBe(7)
  })

  it('have no counterpart on the fences or outside the block', () => {
    expect([4, 8, 0, 20].map((line) => toFileLine(BLOCK, line))).toEqual([null, null, null, null])
    expect([0, 4, -1].map((line) => toNoteLine(BLOCK, line))).toEqual([null, null, null])
  })
})

describe('adapterCommand', () => {
  it('takes the command set for the language, or debugpy for Python', () => {
    expect(adapterCommand('python', {})).toBe('python3 -m debugpy.adapter')
    expect(adapterCommand('python', { python: '  ' })).toBe('python3 -m debugpy.adapter')
    expect(adapterCommand('python', { python: ' my-adapter --stdio ' })).toBe('my-adapter --stdio')
    expect(adapterCommand('bash', { bash: 'bash-debug-adapter' })).toBe('bash-debug-adapter')
  })

  it('has none for a language with no usual adapter and none set', () => {
    expect(adapterCommand('rust', {})).toBeNull()
  })
})

describe('launchArguments', () => {
  it('tells debugpy to run the file with its output sent back and only the user’s code stepped through', () => {
    expect(launchArguments('python', '/t/block.py', '/v/Notes')).toEqual({
      name: 'Stone',
      type: 'python',
      request: 'launch',
      program: '/t/block.py',
      cwd: '/v/Notes',
      console: 'internalConsole',
      redirectOutput: true,
      justMyCode: true,
      stopOnEntry: false
    })
  })

  it('gives any other adapter the program and the folder', () => {
    expect(launchArguments('bash', '/t/block.sh', '/v')).toEqual({ name: 'Stone', request: 'launch', program: '/t/block.sh', cwd: '/v', stopOnEntry: false })
  })
})

describe('pausedFrame', () => {
  const frames = [
    { id: 7, name: 'helper', line: 40, source: { path: '/usr/lib/python3/json/__init__.py' } },
    { id: 8, name: 'main', line: 2, source: { path: '/t/block.py' } },
    { id: 9, name: '<module>', line: 3, source: { path: '/t/block.py' } }
  ]

  it('is the innermost frame in the block’s own file', () => {
    expect(pausedFrame(frames, '/t/block.py')).toEqual({ id: 8, name: 'main', fileLine: 2 })
  })

  it('is the innermost frame of all, with no line in the block, when none is in its file', () => {
    expect(pausedFrame(frames.slice(0, 1), '/t/block.py')).toEqual({ id: 7, name: 'helper', fileLine: null })
    expect(pausedFrame([{ id: 1, name: 'x', line: 1 }], '/t/block.py')).toEqual({ id: 1, name: 'x', fileLine: null })
  })

  it('is none when the adapter gave no frames', () => {
    expect(pausedFrame([], '/t/block.py')).toBeNull()
  })
})

describe('variableRows', () => {
  it('lists the user’s names, leaving out the groups and dunder names debugpy adds', () => {
    const variables = [
      { name: 'special variables', value: '', variablesReference: 3 },
      { name: 'function variables', value: '', variablesReference: 4 },
      { name: '__name__', value: "'__main__'", type: 'str', variablesReference: 0 },
      { name: 'a', value: '1', type: 'int', variablesReference: 0 },
      { name: 'names', value: "['x', 'y']", type: 'list', variablesReference: 5 }
    ]
    expect(variableRows(variables)).toEqual([
      { name: 'a', type: 'int', value: '1' },
      { name: 'names', type: 'list', value: "['x', 'y']" }
    ])
  })

  it('shortens a long value and leaves a missing type blank', () => {
    const [row] = variableRows([{ name: 's', value: 'x'.repeat(500), variablesReference: 0 }])
    expect(row.type).toBe('')
    expect(row.value).toHaveLength(200)
    expect(row.value.endsWith('…')).toBe(true)
  })
})

describe('lines in a block, for any block and line', () => {
  it('come back to the same note line through the file, inside the block’s body only', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 50 }), fc.integer({ min: 1, max: 30 }), fc.integer({ min: -5, max: 90 }), (start, size, line) => {
        const block = { start, end: start + size + 1, lang: 'py', body: '' }
        const fileLine = toFileLine(block, line)
        const inBody = line > block.start && line < block.end
        expect(fileLine !== null).toBe(inBody)
        if (fileLine !== null) {
          expect(fileLine).toBeGreaterThanOrEqual(1)
          expect(toNoteLine(block, fileLine)).toBe(line)
        }
        // And the other way: a file line has a note line exactly when it is one of the body's.
        const noteLine = toNoteLine(block, line)
        expect(noteLine !== null).toBe(line >= 1 && line <= size)
      })
    )
  })
})
