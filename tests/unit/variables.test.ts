import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { VARIABLES_MARK, parseVariables, variablesProbe } from '../../src/shared/variables'

describe('variablesProbe', () => {
  it('asks Python and jshell for their names, and has nothing for other sessions', () => {
    expect(variablesProbe('python')).toContain(VARIABLES_MARK)
    expect(variablesProbe('java')).toBe('/vars')
    expect(variablesProbe('bash')).toBeNull()
  })

  it('leaves no name of its own behind in Python', () => {
    expect(variablesProbe('python')).not.toMatch(/^\s*\w+\s*=/m)
  })
})

describe('parseVariables', () => {
  it('reads Python’s answer, after whatever else was printed', () => {
    const out = `noise\n${VARIABLES_MARK}[["x", "int", "5"], ["names", "list", "['a', 'b']"]]\n`
    expect(parseVariables('python', out)).toEqual([
      { name: 'x', type: 'int', value: '5' },
      { name: 'names', type: 'list', value: "['a', 'b']" }
    ])
  })

  it('reads jshell’s /vars', () => {
    const out = '|    int x = 5\n|    String s = "hi there"\n|    List<Integer> xs = [1, 2]\n'
    expect(parseVariables('java', out)).toEqual([
      { name: 'x', type: 'int', value: '5' },
      { name: 's', type: 'String', value: '"hi there"' },
      { name: 'xs', type: 'List<Integer>', value: '[1, 2]' }
    ])
  })

  it('has nothing for an answer it cannot read', () => {
    expect(parseVariables('python', 'no mark here')).toBeNull()
    expect(parseVariables('python', `${VARIABLES_MARK}not json`)).toBeNull()
    expect(parseVariables('python', `${VARIABLES_MARK}{"a": 1}`)).toBeNull()
    expect(parseVariables('python', `${VARIABLES_MARK}[[1, 2]]`)).toBeNull()
    expect(parseVariables('bash', 'x=1')).toBeNull()
  })

  it('leaves out the values Stone’s anchors leave in jshell, one a block (decision 649)', () => {
    const out = '|    int x = 5\n|    String $3 = "__STONE_ab12cd34__:SNIPPET"\n|    int $4 = 7\n'
    expect(parseVariables('java', out)).toEqual([
      { name: 'x', type: 'int', value: '5' },
      { name: '$4', type: 'int', value: '7' }
    ])
  })

  it('reads an empty jshell as no variables', () => {
    expect(parseVariables('java', '')).toEqual([])
  })
})

describe('parseVariables, for any Python variables', () => {
  it('gives back what Python reported', () => {
    const variable = fc.record({ name: fc.stringMatching(/^[a-z_]\w{0,6}$/), type: fc.stringMatching(/^\w{1,6}$/), value: fc.string({ maxLength: 20 }) })
    fc.assert(
      fc.property(fc.array(variable, { maxLength: 8 }), (vars) => {
        const out = `${VARIABLES_MARK}${JSON.stringify(vars.map((v) => [v.name, v.type, v.value]))}`
        expect(parseVariables('python', out)).toEqual(vars)
      })
    )
  })
})
