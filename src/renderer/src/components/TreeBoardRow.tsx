import { IconBoard } from '../ui/icons'
import { treeIndent } from '../lib/tree-indent'
import { showBoard } from '../open-board'
import { isSelected, useTreeSelection } from '../tree-selection'
import type { TreeDrop } from './tree-dnd'

/** A board's name as the tree shows it, as a note's is shown, without its extension. */
export function boardLabel(relPath: string): string {
  return relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.canvas$/i, '')
}

/** A board in the file tree, which opens it in the canvas view (decision 577) and has a menu as a note does (578). */
export function TreeBoardRow({
  relPath,
  depth,
  onMenu,
  drop
}: {
  relPath: string
  depth: number
  onMenu: (event: React.MouseEvent, relPath: string) => void
  drop: TreeDrop
}) {
  const selected = useTreeSelection((selection) => isSelected(selection, 'board', relPath))
  return (
    <button
      type="button"
      className="treerow"
      data-treerow
      data-path={relPath}
      data-kind="board"
      role="treeitem"
      tabIndex={-1}
      aria-selected={selected}
      {...drop.dragProps({ kind: 'board', path: relPath })}
      // A drop on a board lands in the folder it sits in, as on a note (decision 579).
      {...drop.dropProps(relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : '')}
      style={treeIndent(depth)}
      data-tip={`${relPath} · board`}
      aria-label={`${boardLabel(relPath)}, board`}
      onClick={() => showBoard(relPath)}
      onContextMenu={(event) => onMenu(event, relPath)}
    >
      <span className="treerow__twist" />
      <span className="treerow__icon">
        <IconBoard size={15} />
      </span>
      <span className="treerow__label truncate">{boardLabel(relPath)}</span>
    </button>
  )
}
