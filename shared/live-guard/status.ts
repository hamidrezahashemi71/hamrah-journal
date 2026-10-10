import type { RuleId } from './facts.ts'
import type { ReaderState } from './notify/plan-pushes.ts'

/**
 * **What the live guard is doing right now** — said on the day view beside its alerts, because a guard that is silent
 * must be telling apart from one that is not running (5L-A). Every way of not watching is its own state:
 *
 * - `off` — this process runs no guard (a test run, or `HAMRAH_LIVE_GUARD=off`).
 * - `starting` — the first read has not come back yet.
 * - `absent` — no connector, no terminal, or a connector from before `GET /live` existed (`route`).
 * - `unreadable` — something answered, and not in this shape: a defect, never shown as absence (D-241).
 * - `unbound` — the terminal is on a login no journal account is linked to. Nothing is guarded, and nothing guessed.
 * - `clock` — the broker's clock has never been measured for this login, so its day cannot be placed.
 * - `watching` — judging this account. `unavailable` names rules a fact was missing for; `unpriced`, open symbols the
 *   journal has no instrument for. `reader` is whether the recorder EA is reading the notify queue for this login —
 *   `never` on an account where no recorder runs, so no alert can reach his phone (5L-A-2).
 */
export type GuardStatus =
  | { readonly state: 'off' | 'starting' | 'unreadable' | 'clock' }
  | { readonly state: 'absent'; readonly reason: 'connector' | 'terminal' | 'route' }
  | { readonly state: 'unbound'; readonly login: number }
  | {
      readonly state: 'watching'
      readonly account_id: string
      readonly login: number
      /** When it last judged, as an instant with his offset. */
      readonly at: string
      readonly broker_day: string
      readonly unavailable: readonly RuleId[]
      readonly unpriced: readonly string[]
      readonly day_pnl_minor: number | null
      readonly balance_at_day_start_minor: number | null
      readonly reader: ReaderState
    }
