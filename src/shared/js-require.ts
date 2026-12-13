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
  /(?<![\w$.])(?:const|let|var)\s*[{[][^=]*(?<![\w$.])require(?![\w$])[^=]*[}\]]\s*=/,
  /(?<![\w$.])import\s+(?:require(?![\w$])|\{[^}]*(?<![\w$.])require(?![\w$])[^}]*\})/
]

// On the block's first line, so every line the block has, and every line number an error names, stays where it is.
const GIVEN =
  "import { createRequire as stoneCreateRequire } from 'node:module'; " +
  'const require = stoneCreateRequire(import.meta.url); '

export function usesUndeclaredRequire(code: string): boolean {
  return USED.test(code) && !DECLARED.some((declared) => declared.test(code))
}

/** The block as its file holds it: with a `require` put before its first line when it uses one it does not declare. */
export function withRequire(code: string): string {
  return usesUndeclaredRequire(code) ? GIVEN + code : code
}
