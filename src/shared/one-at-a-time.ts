/**
 * A runner that starts each task once the one before it has finished. A file changed by reading it, changing the
 * copy and writing it back lost a change made in between, and two writes through one temporary file failed when the
 * first had already moved it into place (decision 469). A task that fails gives its caller the error and lets the
 * next one run.
 */
export function oneAtATime(): <T>(task: () => Promise<T>) => Promise<T> {
  let last: Promise<unknown> = Promise.resolve()
  return (task) => {
    const run = last.then(task)
    last = run.catch(() => undefined)
    return run
  }
}
