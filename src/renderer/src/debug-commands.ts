import type { CommandDef } from './commands'
import { useStone } from './store'
import { activeEditor } from './editor/insert'
import { toggleBreakpointAtCaret } from './editor/breakpoints'
import { debugBlockAtCaret, debugControl, useDebug } from './debug-state'
import { IconArrowRight, IconChevronDown, IconChevronLeft, IconPlay, IconStop } from './ui/icons'

/** VS Code's debugging keys, on the block at the caret. */
export const DEBUG_COMMANDS: CommandDef[] = [
  {
    id: 'debug-code-block',
    label: 'Debug the code block, or continue',
    group: 'Editor',
    icon: IconPlay,
    defaultKeys: ['F5'],
    run: () => {
      const session = useDebug.getState().session
      if (session?.status === 'paused') return debugControl('continue')
      if (session && session.status !== 'ended') return
      const view = activeEditor()
      if (view) debugBlockAtCaret(view)
    }
  },
  {
    id: 'toggle-breakpoint',
    label: 'Toggle a breakpoint on this line',
    group: 'Editor',
    icon: IconStop,
    defaultKeys: ['F9'],
    run: () => {
      const view = activeEditor()
      if (view && !toggleBreakpointAtCaret(view)) {
        useStone.getState().toast('Breakpoints go on a line of code in a block.', 'info')
      }
    }
  },
  { id: 'debug-step-over', label: 'Debugger: step over', group: 'Editor', icon: IconArrowRight, defaultKeys: ['F10'], run: () => debugControl('next') },
  { id: 'debug-step-into', label: 'Debugger: step into', group: 'Editor', icon: IconChevronDown, defaultKeys: ['F11'], run: () => debugControl('stepIn') },
  { id: 'debug-step-out', label: 'Debugger: step out', group: 'Editor', icon: IconChevronLeft, defaultKeys: ['Shift+F11'], run: () => debugControl('stepOut') },
  { id: 'debug-stop', label: 'Debugger: stop', group: 'Editor', icon: IconStop, defaultKeys: ['Shift+F5'], run: () => debugControl('stop') }
]
