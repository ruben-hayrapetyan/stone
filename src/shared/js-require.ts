/**
 * A `require` for a JavaScript block run on its own (decision 515).
 *
 * Such a block is written to an `.mjs` file, an ES module, where Node defines no `require`, so a snippet that works in
 * a notebook, whose driver has one, failed on its own with "require is not defined in ES module scope". A block that
 * uses one without declaring it is given one from `createRequire`; one that declares its own is left as written, or
 * Node would say `require` was declared twice.
 */

// A use of the name itself, not of `myrequire`, `$require` or `module.require`.
const USED = /(?<![\w$.])require\s*[(.]/
const DECLARED = [
  /(?<![\w$.])(?:const|let|var|function|class)\s+require(?![\w$])/,
  /(?<![\w$.])(?:const|let|var)\s*[{[][^=]*(?<![\w$.])require(?![\w$])[^=]*[}\]]\s*=/
]
// What an import binds, between `import` and `from`.
const IMPORT_CLAUSE = /(?<![\w$.])import\s+([^;'"`]*?)\s*from\s*['"]/g

/**
 * Given after the block's last line, as an import is hoisted and so is there from line 1: put before line 1, it
 * showed as the block's line in an error there, with the column 120 characters on, and came before a `#!` line,
 * which must be first (decision 593). It resolves from the block's file, as before.
 */
const GIVEN =
  "import { require } from 'data:text/javascript,import{createRequire}from\"node:module\";" +
  "export const require=createRequire(process.argv[1])'"

export function usesUndeclaredRequire(code: string): boolean {
  return USED.test(code) && !DECLARED.some((declared) => declared.test(code)) && !importsRequire(code)
}

/** The block as its file holds it: with a `require` given after its last line when it uses one it does not declare. */
export function withRequire(code: string): string {
  if (!usesUndeclaredRequire(code)) return code
  return `${code.endsWith('\n') ? code : `${code}\n`}${GIVEN}`
}

function importsRequire(code: string): boolean {
  return [...code.matchAll(IMPORT_CLAUSE)].some(([, clause]) => bindsRequire(clause))
}

/** Whether an import clause binds the name: as its default, as a namespace, or as a named import's local name. */
function bindsRequire(clause: string): boolean {
  const named = /\{([^}]*)\}/.exec(clause)
  const locals = named ? named[1].split(',').map((spec) => spec.trim().split(/\s+as\s+/).at(-1)) : []
  const others = clause
    .replace(/\{[^}]*\}/, '')
    .split(',')
    .map((part) => part.trim().replace(/^\*\s*as\s+/, ''))
  return [...locals, ...others].includes('require')
}
