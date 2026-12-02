import { useEffect, useState } from 'react'
import type { SessionVariable } from '@shared/variables'

/**
 * What a note's session holds now, as VS Code's Variables view shows a
 * paused program's: each name, its type and its value, asked of the session
 * after every block that runs in it.
 */
export function SessionVariables({ notePath, langId, count }: { notePath: string; langId: string; count: number }) {
  const [variables, setVariables] = useState<SessionVariable[] | null>(null)

  useEffect(() => {
    let alive = true
    void window.stone.code.variables(notePath, langId).then(
      (found) => alive && setVariables(found),
      () => alive && setVariables(null)
    )
    return () => {
      alive = false
    }
  }, [notePath, langId, count])

  if (!variables) return null
  if (variables.length === 0) return <p className="session-vars__empty">Nothing defined yet.</p>
  return (
    <table className="session-vars" aria-label="Variables in the session">
      <tbody>
        {variables.map((v) => (
          <tr key={v.name} className="session-vars__row">
            <td className="session-vars__name">{v.name}</td>
            <td className="session-vars__type">{v.type}</td>
            <td className="session-vars__value">{v.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
