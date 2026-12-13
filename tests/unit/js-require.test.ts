/**
 * A JavaScript block run on its own that uses `require` without declaring it gets one from `createRequire`
 * (PROGRESS.md decision 515). Such a block is an ES module, where Node defines no `require`, so a snippet that works
 * in a notebook failed on its own with "require is not defined in ES module scope". A block that declares its own is
 * left as written, or Node would say `require` was declared twice.
 */
import fc from 'fast-check'
import { afterAll, describe, expect, it } from 'vitest'
import { usesUndeclaredRequire, withRequire } from '../../src/shared/js-require'
import { runCode } from '../../src/main/run-code'
import { endAllSessions } from '../../src/main/code-session'

afterAll(() => endAllSessions())

describe('a JavaScript block’s require (decision 515)', () => {
  it('is given when the block calls require or reads from it, on its first line', () => {
    const code = "const fs = require('node:fs')\nconsole.log(typeof fs.readFileSync)"
    expect(usesUndeclaredRequire(code)).toBe(true)
    expect(usesUndeclaredRequire("console.log(require.resolve('node:fs'))")).toBe(true)
    const given = withRequire(code).split('\n')
    expect(given).toHaveLength(2)
    const given0 = /^import \{ createRequire as \w+ \} from 'node:module'; const require = \w+\(import\.meta\.url\); /
    expect(given[0]).toMatch(given0)
    expect(given[0].endsWith("const fs = require('node:fs')")).toBe(true)
    expect(given[1]).toBe('console.log(typeof fs.readFileSync)')
  })

  it('is left out when the block declares its own, in any of the ways it may', () => {
    for (const own of [
      "import { createRequire } from 'node:module'\nconst require = createRequire(import.meta.url)\nrequire('x')",
      "let require = () => 1\nrequire('x')",
      "var require\nrequire('x')",
      "function require(id) { return id }\nrequire('x')",
      "const { require } = helpers\nrequire('x')",
      "import { require } from './shim.mjs'\nrequire('x')",
      "import require from './shim.mjs'\nrequire('x')"
    ]) {
      expect(usesUndeclaredRequire(own)).toBe(false)
      expect(withRequire(own)).toBe(own)
    }
  })

  it('is left out when the block uses none: another name, a property, or none at all', () => {
    const none = ["console.log('hi')", 'myrequire(1)', 'module.require(1)', 'const required = 1', '$require(1)']
    for (const code of none) expect(withRequire(code)).toBe(code)
  })
})

describe('a JavaScript block run on its own (decision 515)', () => {
  async function run(code: string): Promise<{ code: number | null; out: string; err: string }> {
    const output = { out: '', err: '' }
    const onChunk = (stream: 'out' | 'err', text: string): void => void (output[stream] += text)
    const request = { id: `js-${code.length}`, lang: 'js', code, cwd: null, timeoutMs: 20_000, overrides: {} }
    const result = await runCode({ ...request, host: null, onChunk })
    return { code: result.code, ...output }
  }

  it('can require, and its errors keep their line numbers', async () => {
    const code = ["const fs = require('node:fs')", 'console.log(typeof fs.readFileSync)', "throw new Error('line 3')"]
    const result = await run(code.join('\n'))
    expect(result.out.trim()).toBe('function')
    expect(result.err).toMatch(/main\.mjs:3\b/)
  }, 30_000)

  it('still imports, and a block with its own createRequire runs as written', async () => {
    const own = "import { createRequire } from 'node:module'\nconst require = createRequire(import.meta.url)\n"
    const result = await run(`${own}console.log(typeof require('node:path').join)`)
    expect([result.code, result.out.trim()]).toEqual([0, 'function'])
  }, 30_000)
})

describe('a JavaScript block’s require, for any block (decision 515)', () => {
  const line = fc.stringMatching(/^[a-z (){};=.'0-9]{0,30}$/)

  it('keeps every line of the block where it was, the first after what is put before it', () => {
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 5 }), (lines) => {
        const code = [...lines, "require('x')"].join('\n')
        const given = withRequire(code).split('\n')
        expect(given.slice(1)).toEqual(code.split('\n').slice(1))
        expect(given[0].endsWith(code.split('\n')[0])).toBe(true)
      })
    )
  })
})
