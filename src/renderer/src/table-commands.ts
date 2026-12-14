import type { CommandDef } from './commands'
import { runInTableCell, TABLE_CELL_ACTIONS } from './editor/table-cell-commands'
import { useStone } from './store'
import { IconTable } from './ui/icons'

/** A table cell's rows and columns, findable in the palette (decision 605). */
export const TABLE_COMMANDS: CommandDef[] = TABLE_CELL_ACTIONS.map(({ id, label, keys, op }) => ({
  id,
  label,
  group: 'Editor',
  icon: IconTable,
  defaultKeys: [],
  editorKeys: [keys],
  run: () => {
    if (!runInTableCell(op)) useStone.getState().toast('Put the caret in a table cell first.')
  }
}))
