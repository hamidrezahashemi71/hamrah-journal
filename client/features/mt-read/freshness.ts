import type { GuardStatus } from '../../../shared/live-guard/status.ts'

/**
 * **Is what he sees of MetaTrader current?** (GUARD-BOX-1 C5, the week note's item 8; D-1143) — pure: the guard's status as
 * the page last read it, and the page's own measures of it, in; what «آخرین خواندن از متاتریدر» may say, out.
 *
 * The source is the guard's last ANSWERED read — the moment it last read MetaTrader's live state (`status.at`, every 5 s,
 * `TICK_MS`) — never a read of its own (plan §1.8). **Fresh only while BOTH ages are a finite number in [0, 20 000] ms**:
 * the page's monotonic measure since it saw the read advance, and — on the journal's clock — the read's own instant against
 * `Date.now()`. NaN (a time that does not parse, a memory forgotten on waking) and a negative age (a clock set back) are
 * never fresh: the time can never look fresh over stale data. On a played clock (the simulator, D-735) `Date` is the played
 * time, so the wall-clock age is not a measure there and the page's own decides alone.
 */

/** 20 s — `TICK_MS` × 4 (the owner, 2026-11-26: «at least 20 s»; 15 would flicker at a close, when a tick reads the deals). */
export const STALE_AFTER_MS = 20_000

/** An age that may be said as fresh: finite, not negative, at most the bound — 20 000 is fresh, 20 001 is not. */
export function withinBound(ageMs: number): boolean {
  return Number.isFinite(ageMs) && ageMs >= 0 && ageMs <= STALE_AFTER_MS
}

export interface FreshnessInput {
  /** The status as the page last read it; null before the first answer, on a past day, or outside a day panel. */
  readonly status: GuardStatus | null
  /** The account on screen: a read of another is not a read of his. */
  readonly accountId: string
  /** On the page's monotonic clock, since it saw the read advance; NaN while it has seen none since it last forgot. */
  readonly sinceAdvanceMs: number
  /** `Date.now()` less the read's own instant — on a played clock not a measure at all. */
  readonly wallAgeMs: number
  readonly playedClock: boolean
  /** The last instant this visit saw the guard answer for this account — said beside «متاتریدر جواب نمی‌دهد». */
  readonly lastAnswerAt: string | null
}

/**
 * - `none` — the guard does not run in this process, or nothing is known yet: nothing drawn.
 * - `quiet` — starting, waiting for its clock, unbound, or watching another account: the guard's own words say it.
 * - `silent` — the connector, the terminal or its route does not answer, or MetaTrader's answer cannot be read.
 * - `read` — a read of this account: its instant, whether it is fresh, and the age to say beside it (null: none to say).
 */
export type ReadState =
  | { readonly shows: 'none' }
  | { readonly shows: 'quiet' }
  | { readonly shows: 'silent'; readonly lastAnswerAt: string | null }
  | { readonly shows: 'read'; readonly at: string; readonly fresh: boolean; readonly ageMs: number | null }

export function freshnessOf(input: FreshnessInput): ReadState {
  const { status } = input
  if (status === null || status.state === 'off') return { shows: 'none' }
  if (status.state === 'absent' || status.state === 'unreadable') return { shows: 'silent', lastAnswerAt: input.lastAnswerAt }
  if (status.state !== 'watching' || status.account_id !== input.accountId) return { shows: 'quiet' }
  const fresh = withinBound(input.sinceAdvanceMs) && (input.playedClock || withinBound(input.wallAgeMs))
  // The age said is the read's own on the journal; the page's on a played clock. Once forgotten, none is said until a read.
  const said = input.playedClock ? input.sinceAdvanceMs : input.wallAgeMs
  const ageMs = Number.isFinite(input.sinceAdvanceMs) && Number.isFinite(said) && said >= 0 ? said : null
  return { shows: 'read', at: status.at, fresh, ageMs }
}

/**
 * **When the one timer steps next** (data-integrity-reviewer's MINOR 1 on C5): the next whole step, or sooner — the first
 * millisecond past the bound of any age now within it, so the fresh ink never outlives 20 000 ms by up to a step (most on
 * the simulator, where every answer re-arms the age). An age not within the bound (NaN, negative, already past) asks for
 * nothing early. Never less than 1 ms.
 */
export function nextStepMs(agesMs: readonly number[], stepMs: number): number {
  let next = stepMs
  for (const age of agesMs) if (withinBound(age)) next = Math.min(next, STALE_AFTER_MS + 1 - age)
  return Math.max(1, Math.ceil(next))
}

/** The age in his words' units: whole seconds under a minute, whole minutes after (`agoMin`, kept for a stale age). */
export function ageParts(ageMs: number): { readonly unit: 's' | 'min'; readonly value: number } {
  const seconds = Math.floor(ageMs / 1000)
  return seconds < 60 ? { unit: 's', value: seconds } : { unit: 'min', value: Math.floor(seconds / 60) }
}
