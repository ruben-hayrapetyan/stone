/**
 * Which throwaway sessions belong to which run of the scenarios. The leak sweep
 * stops only its own run's copies: two runs at once used to stop each other's
 * apps mid-test.
 */
import fs from 'node:fs'
import path from 'node:path'

const RUN_FILE = 'run-id'

/** The run the scenarios belong to, set by the global setup and inherited by every test worker. */
export const RUN_ENV = 'STONE_UI_RUN'

export function markSession(dir: string, run: string): void {
  fs.writeFileSync(path.join(dir, RUN_FILE), run)
}

export function sessionsOfRun(root: string, run: string | undefined): string[] {
  if (!run) return []
  return fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.startsWith('stone-ui-'))
    .map((entry) => path.join(root, entry.name))
    .filter((dir) => {
      try {
        return fs.readFileSync(path.join(dir, RUN_FILE), 'utf8') === run
      } catch {
        return false
      }
    })
}
