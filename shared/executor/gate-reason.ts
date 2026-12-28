import type { Mood } from '../schemas/day-mood.ts'
import type { Direction } from '../schemas/primitives.ts'
import type { OwnOrdersReason } from './plan-orders.ts'
import type { Heartbeat } from './protocol.ts'

/**
 * **Why a send gate passed or refused** — each row's key and its numbers; the words are the client's (C3, `gateText.ts`).
 * Moved here whole from `send-gates.ts`, which re-exports them, when PAUSE-1's reason would have taken that file past the
 * 250-line rule (its commit 1, no behaviour change).
 */
export type GateReason =
  | { readonly key: 'complete' } | { readonly key: 'incomplete'; readonly missing: readonly PlanField[] }
  | { readonly key: 'stop-side' } | { readonly key: 'target-side' } | { readonly key: 'not-today'; readonly plan_day: string } | { readonly key: 'not-open' } | { readonly key: 'awaiting-trigger' }
  | { readonly key: 'rr-ok' | 'rr-below'; readonly rr_hundredths: number; readonly min_hundredths: number; readonly source: 'setup' | 'account' }
  | { readonly key: 'rr-unset'; readonly rr_hundredths: number | null }
  // A two-target plan (PLAN-PARTS-2, D-1237): what a half is refused for, and each half's R:R — the average is information only.
  | { readonly key: 'target2-side' } | { readonly key: 'half-empty'; readonly half: 1 | 2 }
  | { readonly key: 'half-below-min'; readonly half: 1 | 2; readonly lots_hundredths: number; readonly min_lot: number }
  | { readonly key: 'half-off-step'; readonly half: 1 | 2; readonly lots_hundredths: number; readonly lot_step: number }
  | { readonly key: 'rr-parts-ok' | 'rr-parts-below'; readonly first_hundredths: number; readonly second_hundredths: number; readonly average_hundredths: number | null; readonly min_hundredths: number; readonly source: 'setup' | 'account' }
  | { readonly key: 'rr-parts-unset'; readonly first_hundredths: number; readonly second_hundredths: number; readonly average_hundredths: number | null }
  | { readonly key: 'risk-ok' | 'risk-above'; readonly risk_minor: number; readonly cap_minor: number }
  | { readonly key: 'risk-unset'; readonly risk_minor: number } | { readonly key: 'unpriced' } | { readonly key: 'exit-cost-unknown' }
  // RISK-FRAME-1 (D-1207): a framed symbol — its clause measures to the stop (`distance_minor`); the ✓ names the account's
  // clause too, `risk_minor` with the exit cost against `cap_minor`, null where the account has no limit.
  | { readonly key: 'risk-above-symbol'; readonly symbol: string; readonly distance_minor: number; readonly cap_minor: number }
  | { readonly key: 'risk-ok-symbol'; readonly symbol: string; readonly distance_minor: number; readonly symbol_cap_minor: number; readonly risk_minor: number; readonly cap_minor: number | null }
  | { readonly key: 'budget-ok' | 'budget-low'; readonly room_minor: number; readonly risk_minor: number }
  | { readonly key: 'budget-unset' } | { readonly key: 'budget-unknown' } | { readonly key: 'daily-limit-reached' }
  // RISK-FRAME-1 session 2 (D-1209): S4's symbol clause — the symbol's cap less its realized loss, its positions' risk and its
  // orders waiting; S5's open-risk clause with the orders waiting (`n` of them; `sum_minor` positions + orders, before this plan).
  | { readonly key: 'symbol-low'; readonly symbol: string; readonly room_minor: number; readonly risk_minor: number }
  | { readonly key: 'pending-low'; readonly n: number; readonly sum_minor: number; readonly risk_minor: number; readonly limit_minor: number }
  // What MetaTrader holds waiting, not known: not read, a position opened since the guard's read, an order not priceable.
  | { readonly key: 'pending-unread' } | { readonly key: 'positions-moved' }
  | { readonly key: 'pending-no-stop'; readonly ticket: string } | { readonly key: 'pending-unpriced'; readonly symbol: string }
  | { readonly key: 'pending-scale'; readonly ticket: string; readonly symbol: string }
  // S10 (D-1209): one leg at a time on a symbol and side until break-even — a position's `POSITION:`, an order's `ORDER:`, or an
  // unanswered send's `H#<id>` (the comment the EA gives its order).
  | { readonly key: 'stack-ok'; readonly side: Direction; readonly symbol: string }
  | { readonly key: 'leg-before-be' | 'order-live'; readonly side: Direction; readonly symbol: string; readonly ticket: string }
  | { readonly key: 'prop-ok' } | { readonly key: 'prop-unset' }
  | { readonly key: 'prop-low'; readonly which: PropRoom; readonly room_minor: number; readonly risk_minor: number }
  | { readonly key: 'prop-unknown'; readonly which: PropRoom }
  | { readonly key: 'day-ok' } | { readonly key: 'day-ended' } | { readonly key: 'mood-gate'; readonly mood: Mood }
  | { readonly key: 'paused'; readonly until_broker_unix: number | null } // PAUSE-1 (D-1121): null — «تا خودم ادامه دهم»
  | { readonly key: 'max-trades'; readonly n: number; readonly max: number } | { readonly key: 'revenge'; readonly until_broker_unix: number }
  | { readonly key: 'hours' } | { readonly key: 'near-rollover' }
  | OwnOrdersReason | { readonly key: 'sibling-live' }
  | { readonly key: 'sibling-filled' } | { readonly key: 'sibling-unread' } | { readonly key: 'by-hand' } // D-1273: said only once the plan's own orders pass
  | { readonly key: 'sibling-by-hand' } | { readonly key: 'ticketed' } // D-1274: the same
  | { readonly key: 'healthy'; readonly mode: Heartbeat['mode']; readonly version: string }
  | { readonly key: 'guard-stale' } | { readonly key: 'heartbeat-stale' } | { readonly key: 'ea-disabled' } | { readonly key: 'algo-off' } | { readonly key: 'wrong-login'; readonly login: number }
  | { readonly key: 'switch-on' } | { readonly key: 'switch-off' } | { readonly key: 'no-token' } | { readonly key: 'no-login' }
  | { readonly key: 'no-facts' }

export type PlanField = 'symbol' | 'side' | 'entry' | 'stop' | 'target' | 'lots'
export type PropRoom = 'open-risk' | 'daily' | 'total'
