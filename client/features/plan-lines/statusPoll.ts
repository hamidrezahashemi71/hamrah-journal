/** How often a tab that shows the indicator's status reads it again while shown (the plan's §2.2). */
export const STATUS_EVERY_MS = 5000
/** One read this long after a write of his — the indicator redraws within a second and reports at once (§2.3). */
export const STATUS_AFTER_WRITE_MS = 1500

/** The clock the poll runs on — the window's, or a test's. */
export interface PollClock {
  readonly set: (run: () => void, ms: number) => number
  readonly clear: (handle: number) => void
}

/**
 * **The indicator's status, read while a tab shows it** (CHART-1, the plan's §2.2; scope-warden's conditions, D-1133) —
 * on `start` (the tab shown), every five seconds after each read, and once ~1.5 s after a write of his; `stop` (the tab
 * left, the panel closed, unmounted) ends it, and nothing runs after. **One read in flight at a time**: a read asked for
 * while one is out waits for it and runs once. The read itself is the caller's, read-only and silent on failure.
 */
export interface StatusPoll {
  readonly start: () => void
  readonly stop: () => void
  readonly afterWrite: () => void
}

export function createStatusPoll(read: () => Promise<void>, clock: PollClock): StatusPoll {
  let running = false
  let inFlight = false
  let again = false
  /** A write came while a read was out: the next wait is the short one (the review of commit 9). */
  let soon = false
  let timer: number | null = null

  const schedule = (ms: number): void => {
    if (timer !== null) clock.clear(timer)
    timer = clock.set(() => { timer = null; void once() }, ms)
  }

  async function once(): Promise<void> {
    if (!running) return
    if (inFlight) {
      again = true
      return
    }
    inFlight = true
    try {
      await read()
    } catch {
      // Read-only and silent: a failed read shows no age, never an error (scope-warden's condition).
    } finally {
      inFlight = false
    }
    if (!running) return
    if (again) {
      again = false
      void once()
      return
    }
    schedule(soon ? STATUS_AFTER_WRITE_MS : STATUS_EVERY_MS)
    soon = false
  }

  return {
    start: () => {
      if (running) return
      running = true
      void once()
    },
    stop: () => {
      running = false
      again = false
      if (timer !== null) clock.clear(timer)
      timer = null
    },
    afterWrite: () => {
      if (!running) return
      if (inFlight) soon = true
      else schedule(STATUS_AFTER_WRITE_MS)
    },
  }
}
