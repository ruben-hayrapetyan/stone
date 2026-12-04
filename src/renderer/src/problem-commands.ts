import type { CommandDef } from './commands'
import { useStone } from './store'
import { activeEditor } from './editor/insert'
import { goToProblem } from './editor/note-problems'
import { IconArrowLeft, IconArrowRight, IconWarning } from './ui/icons'

/** VS Code's keys for its Problems panel and for stepping through problems. */
export const PROBLEM_COMMANDS: CommandDef[] = [
  {
    id: 'show-problems',
    label: 'Show problems',
    group: 'App',
    icon: IconWarning,
    // Not VS Code's Mod+Shift+M, which highlights in a note; the editor also takes Mod+Shift+U and G.
    defaultKeys: ['Mod+Shift+J'],
    run: () => useStone.getState().setSidePanel('problems')
  },
  {
    id: 'next-problem',
    label: 'Go to the next problem',
    group: 'Editor',
    icon: IconArrowRight,
    defaultKeys: ['F8'],
    run: () => {
      const view = activeEditor()
      if (view) goToProblem(view, 1)
    }
  },
  {
    id: 'previous-problem',
    label: 'Go to the previous problem',
    group: 'Editor',
    icon: IconArrowLeft,
    defaultKeys: ['Shift+F8'],
    run: () => {
      const view = activeEditor()
      if (view) goToProblem(view, -1)
    }
  }
]
