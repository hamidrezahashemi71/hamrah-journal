import type { Card } from './schemas/card.ts'
import { cardSecondsWithoutStop } from './stops/stop-evidence.ts'

/**
 * **Why a trade has no R, and what an R stands on** (PLAYS-1C, D-1001) — derived on read, never stored. Pure.
 *
 * R is measured against the stop when set and nothing else (D-375, `trade-outcome.ts`). A trade with none has no R —
 * and these say why, in three causes he can act on, and, for every R, which stop it stands on. A risk he typed
 * afterwards is the fourth basis, `TYPED_LATER`: only ever where there is no recorded R, and kept apart from every
 * figure computed from one (his PLAY-1A Q1).
 *
 * This file reads the shown-only stops (seen at startup, at close) for one thing: to tell «استاپ بعداً گذاشته شد —
 * زمانش دیده نشد» from «بدون استاپ». It computes no risk from them (`shown-only-stops.test.ts`).
 */

/** Why the recorded R is missing — in the order a trade is checked. */
export const R_MISSING_CAUSES = [
  /** No stop when set, and none seen at startup or at close: the trade never showed one. */
  'NO_STOP',
  /** A stop seen at startup or at close only — set some time after the fill, its moment never seen. */
  'STOP_LATER_UNSEEN',
  /** A stop when set, but no risk from it: no definition of the symbol, no volume or entry, or a risk that rounds to 0. */
  'RISK_UNKNOWN',
] as const

export type RMissingCause = (typeof R_MISSING_CAUSES)[number]

/** What an R stands on. The first three are a recorded stop's; the last is his typed risk's. */
export const R_BASES = [
  /** The stop rode on the opening order, or was set within the fill's second — the card's «0 s». */
  'STOP_AT_ENTRY',
  /** Set after the fill (the card's «N s without a stop») — still the stop when set, still the R (D-371). */
  'STOP_LATER',
  /** A stop with no moment: typed on the card, from before 0017, or a stamp that reads before its own fill. */
  'STOP_UNTIMED',
  /** No recorded R: the risk he typed afterwards, in money (0071). */
  'TYPED_LATER',
] as const

export type RBasis = (typeof R_BASES)[number]

export type BasisFacts = Pick<
  Card,
  'stop_price_scaled' | 'stop_source' | 'stop_set_broker_time' | 'mt5_broker_time' | 'startup_stop_scaled' | 'close_stop_scaled'
>

/** Null when the trade has a risk to divide by — `riskMinor` is `initialRiskMinor`'s, the same one R is computed with. */
export function rMissingOf(card: BasisFacts, riskMinor: number | null): RMissingCause | null {
  if (riskMinor !== null && riskMinor > 0) return null
  if (card.stop_price_scaled !== null) return 'RISK_UNKNOWN'
  return card.startup_stop_scaled !== null || card.close_stop_scaled !== null ? 'STOP_LATER_UNSEEN' : 'NO_STOP'
}

/**
 * The basis of the R the trade carries: its recorded R's stop when there is one — a typed risk never replaces it, so
 * a stop the sync records after he typed one wins — else his typed R; null with neither.
 */
export function rBasisOf(card: BasisFacts, recordedR: number | null, typedR: number | null): RBasis | null {
  if (recordedR !== null) {
    const seconds = cardSecondsWithoutStop(card)
    if (seconds === null) return 'STOP_UNTIMED'
    return seconds === 0 ? 'STOP_AT_ENTRY' : 'STOP_LATER'
  }
  return typedR === null ? null : 'TYPED_LATER'
}
