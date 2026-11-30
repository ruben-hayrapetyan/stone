/** Exit codes: 0 ok, 1 bad input or no such element, 2 Stone is not running, 3 Stone failed. */
export const EXIT = { ok: 0, input: 1, notRunning: 2, app: 3 }

/** A failure to report to the person, with the exit code it means. */
export class Failure extends Error {
  constructor(message, code) {
    super(message)
    this.code = code
  }
}
