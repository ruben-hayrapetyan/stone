import type { CodeBlock } from './code-format'
import { ownEntry } from './own-entry'

/**
 * What the debugger needs to know about a block. The block's code is written
 * to a file of its own and run under a Debug Adapter Protocol adapter, so the
 * note's lines and the file's lines are counted against each other here: the
 * line after the opening fence is the file's line 1.
 */

/** debugpy, which VS Code's Python extension uses; installed with `pip install debugpy`. */
const USUAL_ADAPTERS: Record<string, string> = {
  python: 'python3 -m debugpy.adapter'
}

/** Longer values are cut, so a big list does not push the rest of the panel away. */
const VALUE_LENGTH = 200

export function toFileLine(block: CodeBlock, noteLine: number): number | null {
  return noteLine > block.start && noteLine < block.end ? noteLine - block.start : null
}

export function toNoteLine(block: CodeBlock, fileLine: number): number | null {
  return fileLine >= 1 && block.start + fileLine < block.end ? block.start + fileLine : null
}

export function adapterCommand(languageId: string, commands: Record<string, string>): string | null {
  return ownEntry(commands, languageId)?.trim() || ownEntry(USUAL_ADAPTERS, languageId) || null
}

export function launchArguments(languageId: string, program: string, cwd: string): Record<string, unknown> {
  if (languageId === 'python') {
    return {
      name: 'Stone',
      type: 'python',
      request: 'launch',
      program,
      cwd,
      console: 'internalConsole',
      redirectOutput: true,
      justMyCode: true,
      stopOnEntry: false
    }
  }
  return { name: 'Stone', request: 'launch', program, cwd, stopOnEntry: false }
}

interface Frame {
  id: number
  name: string
  line: number
  source?: { path?: string }
}

/** The frame to show: the innermost one in the block's own file, else the innermost of all. */
export function pausedFrame(frames: Frame[], program: string): { id: number; name: string; fileLine: number | null } | null {
  const own = frames.find((frame) => frame.source?.path === program)
  if (own) return { id: own.id, name: own.name, fileLine: own.line }
  const top = frames[0]
  return top ? { id: top.id, name: top.name, fileLine: null } : null
}

interface Variable {
  name: string
  value: string
  type?: string
  variablesReference: number
}

export interface VariableRow {
  name: string
  type: string
  value: string
}

/** debugpy groups what Python itself defines under these, and they are not what the user is watching. */
const GROUPS = new Set(['special variables', 'function variables', 'class variables', 'protected variables'])

export function variableRows(variables: Variable[]): VariableRow[] {
  return variables
    .filter((variable) => !GROUPS.has(variable.name) && !/^__\w+__$/.test(variable.name))
    .map((variable) => ({
      name: variable.name,
      type: variable.type ?? '',
      value: variable.value.length > VALUE_LENGTH ? `${variable.value.slice(0, VALUE_LENGTH - 1)}…` : variable.value
    }))
}
