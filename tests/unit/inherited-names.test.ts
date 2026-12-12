import { describe, expect, it } from 'vitest'
import type { NoteMeta, ViewRollup } from '../../src/shared/types'
import { ownEntry } from '../../src/shared/own-entry'
import { vizKind } from '../../src/shared/viz-langs'
import { commandFor, languageFor } from '../../src/shared/code-langs'
import { formatterFor } from '../../src/shared/code-format'
import { pairContext } from '../../src/shared/pairs'
import { serverCommand } from '../../src/shared/lsp-docs'
import { adapterCommand } from '../../src/shared/debug-lines'
import { markdownToHtml } from '../../src/shared/markdown-html'
import { builtInValue, matches } from '../../src/shared/view-query'
import { buildRelationIndex, evaluateRollup } from '../../src/shared/rollups'
import { vocabFor } from '../../src/renderer/src/lib/vocab'
import { symbolsIn } from '../../src/renderer/src/lib/symbols'
import { compile } from '../../src/renderer/src/viz/expr'
import { accentValue, isAccent } from '../../src/renderer/src/viz/svg'
import { annotate } from '../../src/renderer/src/viz/source'

/**
 * Words every JavaScript object answers to, read as any other word (PROGRESS.md decision 233). Tables kept as plain
 * objects answered `constructor` and `__proto__` from Object's prototype, so a code fence named `constructor`
 * threw while the editor built the note, and blanked the window; a callout or a property with such a name read a
 * function where it should have read nothing. Inside a drawn figure the same words were read as a chart's
 * function, an accent colour, a hash table's probe or a mark's colour (decision 234).
 */

const INHERITED = ['constructor', '__proto__', 'hasOwnProperty', 'toString', 'valueOf']

describe('a table’s own entries', () => {
  it('answers with what the table holds, and nothing for a name it only inherits', () => {
    const table: Record<string, number> = { one: 1, constructor: 2 }
    expect([ownEntry(table, 'one'), ownEntry(table, 'constructor'), ownEntry(table, 'two')]).toEqual([1, 2, undefined])
    expect(INHERITED.map((name) => ownEntry({ one: 1 }, name))).toEqual(INHERITED.map(() => undefined))
  })
})

describe('a code fence with an inherited name', () => {
  it('is no figure, no runnable language and no formatted one, and pairs as code', () => {
    for (const name of INHERITED) {
      expect(vizKind(name)).toBeNull()
      expect(languageFor(name)).toBeNull()
      expect(formatterFor(name, {})).toBeNull()
      expect(pairContext(name)).toBe('code')
    }
  })

  it('still runs a language the settings name, even one called constructor', () => {
    expect(languageFor('constructor', { constructor: 'node {file}' })?.command).toBe('node {file}')
    const python = languageFor('python')!
    expect(commandFor({ ...python, id: 'constructor' }, {}, 'darwin')).toBe('python3 {file}')
  })

  it('has no language server, debugger, words or symbols', () => {
    for (const name of INHERITED) {
      expect(serverCommand(name, {})).toBeNull()
      expect(adapterCommand(name, {})).toBeNull()
      expect(vocabFor(name)).toBeNull()
      expect(symbolsIn(name, 'x = 1')).toEqual([])
    }
  })
})

describe('a callout with an inherited name', () => {
  it('prints in the information tone', () => {
    expect(markdownToHtml('> [!constructor] Odd').html).toBe('<div class="callout callout--info"><p><strong>Odd</strong></p></div>')
  })
})

describe('a property with an inherited name', () => {
  const note = (frontmatter: Record<string, unknown>): NoteMeta =>
    ({ relPath: 'a.md', title: 'a', frontmatter, tags: [], taskCount: 0, doneCount: 0, words: 0 }) as unknown as NoteMeta

  it('is empty on a note that does not set it, and holds what a note sets', () => {
    expect(builtInValue(note({}), 'constructor')).toBeUndefined()
    expect(matches(note({}), { property: 'constructor', op: 'empty', value: '' })).toBe(true)
    const own = JSON.parse('{"constructor": "kept"}') as Record<string, unknown>
    expect(builtInValue(note(own), 'constructor')).toBe('kept')
  })

  it('rolls up across a relation as nothing, where the notes do not set it', () => {
    const index = buildRelationIndex([{ from: 't.md', property: 'project', to: 'a.md' }])
    const rollup = { id: 'r', name: 'r', relation: 'project', direction: 'incoming', fn: 'list', target: 'toString' } as ViewRollup
    expect(evaluateRollup(rollup, 'a.md', index, new Map([['t.md', note({})]]), new Map())).toBe('')
  })
})

describe('a word with an inherited name inside a figure (decision 234)', () => {
  it('is no function a chart knows', () => {
    expect(() => compile('constructor(n)')).toThrow('`constructor` is not a name this knows')
    expect(compile('log(n) + 1')(8)).toBe(4)
  })

  it('is no accent colour, so it stays in the label', () => {
    expect([isAccent('constructor'), accentValue('constructor'), isAccent('red')]).toEqual([false, undefined, true])
    expect(annotate('a #constructor')).toEqual({ label: 'a #constructor', sub: undefined })
  })
})
