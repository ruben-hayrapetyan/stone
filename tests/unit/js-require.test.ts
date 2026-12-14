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
  it('is given when the block calls require or reads from it', () => {
    const code = "const fs = require('node:fs')\nconsole.log(typeof fs.readFileSync)"
    expect(usesUndeclaredRequire(code)).toBe(true)
    expect(usesUndeclaredRequire("console.log(require.resolve('node:fs'))")).toBe(true)
    expect(withRequire(code)).not.toBe(code)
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

  it('names the block’s own line and column for an error on its first line (decision 593)', async () => {
    const result = await run("const fs = require('node:fs'); undefinedFn()")
    expect(result.err).toMatch(/main\.mjs:1:32\b/)
    expect(result.err).toContain("const fs = require('node:fs'); undefinedFn()\n")
    expect(result.err).not.toMatch(/createRequire|data:text/)
  }, 30_000)

  it('runs a block that starts with #!, and one importing a namespace as require (decision 593)', async () => {
    const shebang = await run("#!/usr/bin/env node\nconsole.log(typeof require('node:path').join)")
    expect([shebang.code, shebang.out.trim()]).toEqual([0, 'function'])
    const namespace = await run("import * as require from 'node:path'\nconsole.log(typeof require.join)")
    expect([namespace.code, namespace.out.trim(), namespace.err]).toEqual([0, 'function', ''])
  }, 30_000)

  it('still imports, and a block with its own createRequire runs as written', async () => {
    const own = "import { createRequire } from 'node:module'\nconst require = createRequire(import.meta.url)\n"
    const result = await run(`${own}console.log(typeof require('node:path').join)`)
    expect([result.code, result.out.trim()]).toEqual([0, 'function'])
  }, 30_000)
})

// The require put before line 1 showed as the block's line in an error there, with the column 120 characters on,
// broke a block starting with `#!`, and clashed with a block's `import * as require` (decision 593).
describe('a JavaScript block’s require, given after its last line (decision 593)', () => {
  it('leaves every line and column of the block as written, adding one import below it', () => {
    const code = "const fs = require('node:fs')\nundefinedFn()"
    const given = withRequire(code)
    expect(given.startsWith(`${code}\n`)).toBe(true)
    expect(given.slice(code.length + 1)).toMatch(/^import \{ require \} from 'data:text\/javascript,[^'\n]+'$/)
    expect(withRequire(`${code}\n`)).toBe(given)
  })

  it('leaves a block’s #! line first', () => {
    const code = "#!/usr/bin/env node\nconsole.log(require('node:path').sep)"
    expect(withRequire(code).startsWith(code)).toBe(true)
  })

  it('is left out for a block importing the name as a namespace, a default beside it, or another export renamed', () => {
    for (const own of [
      "import * as require from 'node:path'\nrequire.join('a')",
      "import path, * as require from 'node:path'\nrequire.join('a')",
      "import { join as require } from 'node:path'\nrequire('a')",
      "import path, { require } from './shim.mjs'\nrequire('a')"
    ]) {
      expect(usesUndeclaredRequire(own)).toBe(false)
    }
  })

  it('is given to a block that imports require under another name, which leaves the name itself free', () => {
    expect(usesUndeclaredRequire("import { require as shim } from './shim.mjs'\nrequire('a')")).toBe(true)
  })
})

describe('a JavaScript block’s require, for any block (decision 515)', () => {
  const line = fc.stringMatching(/^[a-z (){};=.'0-9]{0,30}$/)

  it('keeps every line of the block where it was, as written, with one line after them (decision 593)', () => {
    fc.assert(
      fc.property(fc.array(line, { minLength: 1, maxLength: 5 }), (lines) => {
        const code = [...lines, "require('x')"].join('\n')
        const given = withRequire(code).split('\n')
        expect(given.slice(0, -1)).toEqual(code.split('\n'))
        expect(given.at(-1)).toMatch(/^import \{ require \} from 'data:/)
      })
    )
  })
})
