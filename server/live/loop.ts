import type { Guard } from './tick.ts'

/**
 * **The one timer in the server** (5L-A, D-386; the owner's ruling of 2026-10-08 that reverses "read on open, never on
 * a timer" for the live guard only). `server/live/timer-confinement.test.ts` fails on a `setInterval` or a
 * `setTimeout` in any other file of `server/` or `shared/`.
 *
 * - **A tick never overlaps the one before it.** A slow MetaTrader read skips the ticks it runs through, so reads
 *   cannot pile up behind the connector's lock.
 * - **A tick that throws is reported and the loop goes on.** The guard must survive one bad answer.
 * - **Never started by a test.** Only `mount.ts` calls this, from the start's composition (`start/journal.ts`, loaded
 *   right after listen, D-958); an in-process test passes a `startLoop` that arms nothing. Since FIELD-1C (D-588) it runs
 *   whenever the journal service runs: its tick rings the #note reminders, and — unless `HAMRAH_LIVE_GUARD=off` — the guard's.
 */
export const TICK_MS = 5000

export function startGuardLoop(guard: Pick<Guard, 'tick'>, intervalMs: number = TICK_MS, report: (cause: unknown) => void = console.error): () => void {
  let running = false
  const timer = setInterval(() => {
    if (running) return
    running = true
    guard.tick().catch(report).finally(() => {
      running = false
    })
  }, intervalMs)
  // The guard never keeps the process alive on its own: the HTTP server does.
  timer.unref()
  return () => {
    clearInterval(timer)
  }
}

/**
 * **One tick of the one loop** (FIELD-1C, D-588; EXEC-1, D-709 — moved here from `mount.ts` by DESK-NOTIFY-1, D-1098, so a
 * test can drive it): each pass in its own try, then the guard when it is on — its call unchanged — and **then, whatever the
 * guard's tick did, the listeners after it**, each in its own try, in a `finally`. A listener sees only what the tick
 * committed, adds only its own milliseconds after it, and cannot fail it; a guard that throws after recording still has
 * its rejection reported by `startGuardLoop` — and its listeners still run (data-integrity-reviewer's MAJOR 2 on the plan:
 * after the `await`, a throw that repeats every tick would silence them for good).
 */
export function loopTick({ passes, guard, on, after, report }: {
  readonly passes: readonly (readonly [string, () => void])[]
  readonly guard: Pick<Guard, 'tick'>
  readonly on: boolean
  readonly after: readonly (() => void)[]
  readonly report: (cause: unknown) => void
}): () => Promise<void> {
  return async () => {
    for (const [, pass] of passes) {
      try {
        pass()
      } catch (cause: unknown) {
        report(cause)
      }
    }
    try {
      if (on) await guard.tick()
    } finally {
      for (const listener of after) {
        try {
          listener()
        } catch (cause: unknown) {
          report(cause)
        }
      }
    }
  }
}

/** `HAMRAH_LIVE_GUARD=off` is how a test run, or he, says no guard: anything else — unset included — is on. */
export function guardEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.HAMRAH_LIVE_GUARD?.trim().toLowerCase() !== 'off'
}
