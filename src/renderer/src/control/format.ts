export interface SnapshotNode {
  ref?: string
  role: string
  name: string
  states: string[]
  depth: number
}

const NAME_LIMIT = 80

function quoteName(name: string): string {
  const oneLine = name.replace(/\s+/g, ' ').trim()
  const short = oneLine.length > NAME_LIMIT ? `${oneLine.slice(0, NAME_LIMIT - 1)}…` : oneLine
  return `"${short.replace(/"/g, '\\"')}"`
}

/** One line of a snapshot: `  [e4] treeitem "Projects" (selected)`. */
export function formatNode(node: SnapshotNode): string {
  const parts: string[] = []
  if (node.ref) parts.push(`[${node.ref}]`)
  parts.push(node.role)
  if (node.name.trim() !== '') parts.push(quoteName(node.name))
  if (node.states.length > 0) parts.push(`(${node.states.join(', ')})`)
  return '  '.repeat(node.depth) + parts.join(' ')
}
