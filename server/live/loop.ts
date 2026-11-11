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

/** `HAMRAH_LIVE_GUARD=off` is how a test run, or he, says no guard: anything else — unset included — is on. */
export function guardEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.HAMRAH_LIVE_GUARD?.trim().toLowerCase() !== 'off'
}
