/**
 * **One save after another** (CHART-1 commit 10's review): each call runs after the one before it has answered, in the
 * order he pressed, so the set that lands last is the set he pressed last — two quick presses never cross on the wire.
 * A failed save does not stop the next.
 */
export function createSaveQueue<T>(put: (value: T) => Promise<void>): (value: T) => Promise<void> {
  let last: Promise<void> = Promise.resolve()
  return (value) => {
    const run = last.then(() => put(value))
    last = run.catch(() => undefined)
    return run
  }
}
