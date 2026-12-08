import type { CSSProperties } from 'react'

/** How far each level of a tree is indented. */
export const TREE_STEP = 14

/**
 * A tree row's indent, and how many indent guides its `::before` draws: one per
 * level it is nested in, as VS Code's explorer draws them (decision 125).
 */
export function treeIndent(depth: number): CSSProperties {
  return { paddingLeft: 6 + depth * TREE_STEP, '--depth': depth } as CSSProperties
}
