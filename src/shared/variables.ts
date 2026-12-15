/**
 * The variables a code session holds, for the inspector, as VS Code's
 * Variables view shows a debugger's. Python is asked with one expression that
 * leaves no name behind; jshell has `/vars`.
 */

export interface SessionVariable {
  name: string
  type: string
  value: string
}

export const VARIABLES_MARK = '__stone_variables__'

const PYTHON_PROBE =
  `print(${JSON.stringify(VARIABLES_MARK)} + __import__('json').dumps(` +
  `[[k, type(v).__name__, repr(v)[:200]] for k, v in list(globals().items())` +
  ` if not k.startswith('_') and type(v).__name__ not in ('module', 'function', 'type', 'builtin_function_or_method')]))`

export function variablesProbe(langId: string): string | null {
  if (langId === 'python') return PYTHON_PROBE
  if (langId === 'java') return '/vars'
  return null
}

function readPython(out: string): SessionVariable[] | null {
  const at = out.lastIndexOf(VARIABLES_MARK)
  if (at < 0) return null
  let rows: unknown
  try {
    rows = JSON.parse(out.slice(at + VARIABLES_MARK.length).split('\n')[0])
  } catch {
    return null
  }
  if (!Array.isArray(rows)) return null
  const fits = (row: unknown): row is [string, string, string] =>
    Array.isArray(row) && row.length === 3 && row.every((cell) => typeof cell === 'string')
  if (!rows.every(fits)) return null
  return rows.map(([name, type, value]) => ({ name, type, value }))
}

const JSHELL_VAR = /^\|\s+(\S.*?)\s+([A-Za-z_$][\w$]*)\s+=\s(.*)$/

/** The value each block's anchor leaves in jshell (decision 649), which is Stone's and no variable of the note's. */
const ANCHOR_VALUE = /^"__STONE_\w+__:SNIPPET"$/

function readJshell(out: string): SessionVariable[] {
  return out.split('\n').flatMap((line) => {
    const m = JSHELL_VAR.exec(line)
    return m && !ANCHOR_VALUE.test(m[3]) ? [{ name: m[2], type: m[1], value: m[3] }] : []
  })
}

export function parseVariables(langId: string, out: string): SessionVariable[] | null {
  if (langId === 'python') return readPython(out)
  if (langId === 'java') return readJshell(out)
  return null
}
