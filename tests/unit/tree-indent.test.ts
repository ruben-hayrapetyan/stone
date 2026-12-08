import { describe, expect, it } from 'vitest'
import { TREE_STEP, treeIndent } from '../../src/renderer/src/lib/tree-indent'

describe('treeIndent', () => {
  it('indents a top-level row by the tree’s margin alone, with no guides', () => {
    expect(treeIndent(0)).toEqual({ paddingLeft: 6, '--depth': 0 })
  })

  it('indents a nested row one step per level, and draws a guide for each', () => {
    expect(treeIndent(2)).toEqual({ paddingLeft: 6 + 2 * TREE_STEP, '--depth': 2 })
    expect(TREE_STEP).toBe(14)
  })
})
