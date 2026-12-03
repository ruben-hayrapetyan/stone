import { useEffect } from 'react'
import { closeDebugger, debugControl, followDebugger, useDebug, type DebugAction, type Debugging } from '../debug-state'
import { IconArrowRight, IconChevronDown, IconChevronLeft, IconPlay, IconStop, IconX } from '../ui/icons'

const CONTROLS: { action: DebugAction; label: string; icon: typeof IconPlay }[] = [
  { action: 'continue', label: 'Continue (F5)', icon: IconPlay },
  { action: 'next', label: 'Step over (F10)', icon: IconArrowRight },
  { action: 'stepIn', label: 'Step into (F11)', icon: IconChevronDown },
  { action: 'stepOut', label: 'Step out (Shift+F11)', icon: IconChevronLeft }
]

function statusText(session: Debugging): string {
  if (session.status === 'starting') return 'Starting the debugger…'
  if (session.status === 'running') return 'Running…'
  if (session.status === 'paused') {
    return session.fileLine !== null && session.line !== null
      ? `Paused on line ${session.fileLine} of the block`
      : `Paused in ${session.frame}, outside the block`
  }
  if (session.error) return session.error
  return session.stopped ? 'Stopped.' : 'Finished.'
}

/** The debugger's controls, the paused frame's names, and what the block printed: VS Code's debug toolbar, side bar and console in one. */
export function DebugBar() {
  const session = useDebug((s) => s.session)
  useEffect(() => followDebugger(), [])
  if (!session) return null
  const paused = session.status === 'paused'
  const live = session.status !== 'ended'

  return (
    <div className="debug-bar" role="region" aria-label="Debugger">
      <div className="debug-bar__head">
        <span className="debug-bar__status" data-error={session.error ? 'true' : undefined}>
          {statusText(session)}
        </span>
        <div className="debug-bar__controls">
          {CONTROLS.map(({ action, label, icon: Icon }) => (
            <button
              key={action}
              type="button"
              className="btn btn--ghost btn--icon btn--sm"
              aria-label={label}
              title={label}
              disabled={!paused}
              onClick={() => debugControl(action)}
            >
              <Icon size={14} />
            </button>
          ))}
          <button
            type="button"
            className="btn btn--ghost btn--icon btn--sm"
            aria-label="Stop (Shift+F5)"
            title="Stop (Shift+F5)"
            disabled={!live}
            onClick={() => debugControl('stop')}
          >
            <IconStop size={14} />
          </button>
          <button type="button" className="btn btn--ghost btn--icon btn--sm" aria-label="Close the debugger" onClick={closeDebugger}>
            <IconX size={14} />
          </button>
        </div>
      </div>
      {paused && session.variables.length > 0 && (
        <table className="debug-bar__vars">
          <tbody>
            {session.variables.map((row) => (
              <tr className="debug-bar__var" key={row.name}>
                <td>{row.name}</td>
                <td className="debug-bar__type">{row.type}</td>
                <td>{row.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {session.output && <pre className="debug-bar__output">{session.output}</pre>}
    </div>
  )
}
