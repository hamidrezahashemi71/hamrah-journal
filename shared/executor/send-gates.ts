import { commissionForMinor, referenceCommissions, type CommissionReference } from '../live-guard/pyramid-sizing.ts'
import type { Deal } from '../schemas/deal.ts'
import { perTradeRiskMinor } from '../live-guard/budget.ts'
import { openRiskRoomMinor } from '../live-guard/prop.ts'
import { plannedRrHundredths, riskForVolumeMinor } from '../risk.ts'
import type { Mood } from '../schemas/day-mood.ts'
import type { Direction } from '../schemas/primitives.ts'
import { budgetRoom, dailyLimitReached, expiryOf, moodGateClosed, outsideHours, revengeUntil, tradesToday, type Judged } from './day-gates.ts'
import type { Heartbeat } from './protocol.ts'

/**
 * **S1–S9: may this plan be sent, now?** (HAMRAH_PLAN_EXECUTOR_SPEC §4.1, EXEC-1 item 3). Pure, over the guard's last
 * judging and the plan. **An absent fact is ✖, never ✓**: a guard that has not read the day cannot say the day's
 * budget has room. A rule he has not set is ✓ and says so («تنظیم نشده») — off is his choice, unknown is not.
 *
 * **A ✖ blocks the send and nothing else** (C7): the plan is saved already, and saving is never blocked. Each row is a
 * key and its numbers; the words are the client's (C3). Every row is computed — the dialog shows all nine, not the
 * first that failed.
 */
export const GATE_IDS = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9'] as const
export type GateId = (typeof GATE_IDS)[number]

export type GateReason =
  | { readonly key: 'complete' } | { readonly key: 'incomplete'; readonly missing: readonly PlanField[] }
  | { readonly key: 'stop-side' } | { readonly key: 'target-side' } | { readonly key: 'not-today'; readonly plan_day: string } | { readonly key: 'not-open' } | { readonly key: 'awaiting-trigger' }
  | { readonly key: 'rr-ok' | 'rr-below'; readonly rr_hundredths: number; readonly min_hundredths: number; readonly source: 'setup' | 'account' }
  | { readonly key: 'rr-unset'; readonly rr_hundredths: number | null }
  | { readonly key: 'risk-ok' | 'risk-above'; readonly risk_minor: number; readonly cap_minor: number }
  | { readonly key: 'risk-unset'; readonly risk_minor: number } | { readonly key: 'unpriced' } | { readonly key: 'exit-cost-unknown' }
  | { readonly key: 'budget-ok' | 'budget-low'; readonly room_minor: number; readonly risk_minor: number }
  | { readonly key: 'budget-unset' } | { readonly key: 'budget-unknown' } | { readonly key: 'daily-limit-reached' }
  | { readonly key: 'prop-ok' } | { readonly key: 'prop-unset' }
  | { readonly key: 'prop-low'; readonly which: PropRoom; readonly room_minor: number; readonly risk_minor: number }
  | { readonly key: 'prop-unknown'; readonly which: PropRoom }
  | { readonly key: 'day-ok' } | { readonly key: 'day-ended' } | { readonly key: 'mood-gate'; readonly mood: Mood }
  | { readonly key: 'max-trades'; readonly n: number; readonly max: number } | { readonly key: 'revenge'; readonly until_broker_unix: number }
  | { readonly key: 'hours' } | { readonly key: 'near-rollover' }
  | { readonly key: 'no-live' } | { readonly key: 'plan-live' } | { readonly key: 'plan-placed' } | { readonly key: 'sibling-live' }
  | { readonly key: 'healthy'; readonly mode: Heartbeat['mode']; readonly version: string }
  | { readonly key: 'guard-stale' } | { readonly key: 'heartbeat-stale' } | { readonly key: 'ea-disabled' } | { readonly key: 'algo-off' } | { readonly key: 'wrong-login'; readonly login: number }
  | { readonly key: 'switch-on' } | { readonly key: 'switch-off' } | { readonly key: 'no-token' } | { readonly key: 'no-login' }
  | { readonly key: 'no-facts' }

export type PlanField = 'symbol' | 'side' | 'entry' | 'stop' | 'target' | 'lots'
export type PropRoom = 'open-risk' | 'daily' | 'total'

export interface GateRow {
  readonly gate: GateId
  readonly pass: boolean
  readonly reason: GateReason
}

export interface SendPlan {
  readonly id: string
  readonly day: string
  readonly open: boolean
  readonly symbol: string | null
  readonly direction: Direction | null
  readonly entry_price_scaled: number | null
  readonly stop_price_scaled: number | null
  readonly target_price_scaled: number | null
  readonly volume_lots_hundredths: number | null
  readonly scenario_group_id: string | null
  /** The plan's setup's own minimum R:R, when it names a setup that has one (CTX-1's first source). */
  readonly setup_rr_min_hundredths: number | null
  /** Whether a broker order was ever placed for it — one per plan, ever (data-integrity-reviewer, M1). */
  readonly had_order: boolean
  readonly awaiting_trigger: boolean // made from a prep level, «تریگر زد» not pressed: locked at the send (UX-8 A2, D-978)
}

export interface SendFacts {
  readonly plan: SendPlan
  /** Today, by the header's rule (`headerCallDay`); null for a login whose clock was never measured. */
  readonly today: string | null
  /** The guard's last judging of this account — null when there is none or it is older than `JUDGED_FRESH_MS`. */
  readonly judged: (Judged & { readonly deals: readonly Deal[] }) | null
  readonly accountRrMinHundredths: number | null
  readonly dayEnded: boolean
  /** The account's live executor orders, each with its plan's either/or group. */
  readonly live: readonly { readonly plan_card_id: string | null; readonly scenario_group_id: string | null }[]
  /** The EA's heartbeat and its age; null when there is no readable file. */
  readonly heartbeat: { readonly beat: Heartbeat; readonly age_ms: number } | null
  readonly login: number | null
  readonly switchOn: boolean
  readonly tokenSet: boolean
  /**
   * **The commission the instance itself vouches for, when the account has no opening deal to read one from** (SIM-2,
   * D-747): the simulator's broker charges none — its replay books no commission, fee or swap (SIM spec §6) — so a SIM
   * account's first plan is sendable. Absent in his journal, where an account with no deal of the symbol still
   * refuses S3 `exit-cost-unknown`: there the cost is a broker's, and unknown until a deal shows it.
   */
  readonly commissionFallback?: CommissionFallback | null
}

/** One side's commission for a volume, as the instance states it (D-747) — the shape of the deal-read reference. */
export type CommissionFallback = CommissionReference

/** How old the guard's last judging may be (three ticks) and the EA's heartbeat (spec §5: 30 s). */
export const JUDGED_FRESH_MS = 15_000
export const HEARTBEAT_FRESH_MS = 30_000

const row = (gate: GateId, pass: boolean, reason: GateReason): GateRow => ({ gate, pass, reason })

/**
 * **When the rows are judged** (PLAN-2 item 3, D-765): at the send press, or while the plan is being written. A plan's
 * moment leaves out what only the press can know — that it is still open and written today (its expiry) and the
 * broker day's rollover — and S7–S9 are not computed for it at all (`plan-gates.ts`). Everything else is one rule.
 */
export type GateMoment = 'send' | 'plan'

/** S1 — complete, on its sides, open, written today (PLAN-SWEEP 4); at the send, first: no prep plan before its trigger (UX-8 A2). */
export function s1(plan: SendPlan, today: string | null, moment: GateMoment = 'send'): GateRow {
  if (moment === 'send' && plan.awaiting_trigger) return row('S1', false, { key: 'awaiting-trigger' })
  const missing: PlanField[] = []
  if (plan.symbol === null) missing.push('symbol')
  if (plan.direction === null) missing.push('side')
  if (plan.entry_price_scaled === null) missing.push('entry')
  if (plan.stop_price_scaled === null) missing.push('stop')
  if (plan.target_price_scaled === null) missing.push('target')
  if (plan.volume_lots_hundredths === null || plan.volume_lots_hundredths <= 0) missing.push('lots')
  if (missing.length > 0) return row('S1', false, { key: 'incomplete', missing })
  const { entry_price_scaled: entry, stop_price_scaled: stop, target_price_scaled: target } = plan as Required<{ [K in keyof SendPlan]: NonNullable<SendPlan[K]> }>
  const long = plan.direction === 'LONG'
  if (long ? stop >= entry : stop <= entry) return row('S1', false, { key: 'stop-side' })
  if (long ? target <= entry : target >= entry) return row('S1', false, { key: 'target-side' })
  if (moment === 'plan') return row('S1', true, { key: 'complete' })
  if (!plan.open) return row('S1', false, { key: 'not-open' })
  if (today === null || plan.day !== today) return row('S1', false, { key: 'not-today', plan_day: plan.day })
  return row('S1', true, { key: 'complete' })
}

/** The plan's risk in minor units with its exit cost — the sizing panel's rule (two commission sides); null when unknown. */
export function planRiskMinor(facts: SendFacts): number | null | 'unpriced' {
  const { plan, judged } = facts
  if (judged === null || plan.symbol === null || plan.entry_price_scaled === null || plan.stop_price_scaled === null || plan.volume_lots_hundredths === null) return null
  const instrument = judged.facts.instruments.get(plan.symbol)
  if (instrument === undefined) return 'unpriced'
  // The sizing panel's own reference: the newest opening deal of the symbol (`referenceCommissions`, owner's ruling 2026-10-11).
  const reference = referenceCommissions(judged.deals)[plan.symbol] ?? facts.commissionFallback ?? undefined
  if (reference === undefined) return null
  const lots = plan.volume_lots_hundredths
  const distance = riskForVolumeMinor({ instrument, entryScaled: plan.entry_price_scaled, stopScaled: plan.stop_price_scaled, volumeLotsHundredths: lots })
  return distance + 2 * commissionForMinor(reference, lots)
}

export function s2(plan: SendPlan, accountMin: number | null): GateRow {
  const rr = plan.entry_price_scaled === null || plan.stop_price_scaled === null || plan.target_price_scaled === null
    ? null : plannedRrHundredths(plan.entry_price_scaled, plan.stop_price_scaled, plan.target_price_scaled)
  const min = plan.setup_rr_min_hundredths !== null ? { value: plan.setup_rr_min_hundredths, source: 'setup' as const }
    : accountMin !== null ? { value: accountMin, source: 'account' as const } : null
  if (min === null) return row('S2', rr !== null, { key: 'rr-unset', rr_hundredths: rr })
  if (rr === null) return row('S2', false, { key: 'rr-below', rr_hundredths: 0, min_hundredths: min.value, source: min.source })
  return row('S2', rr >= min.value, { key: rr >= min.value ? 'rr-ok' : 'rr-below', rr_hundredths: rr, min_hundredths: min.value, source: min.source })
}

export function s3(facts: SendFacts, risk: number | null | 'unpriced'): GateRow {
  if (facts.judged === null) return row('S3', false, { key: 'no-facts' })
  if (risk === 'unpriced') return row('S3', false, { key: 'unpriced' })
  if (risk === null) return row('S3', false, { key: 'exit-cost-unknown' })
  const { facts: guard, evaluation } = facts.judged
  if (guard.limits.risk_pct_max_bp === null) return row('S3', true, { key: 'risk-unset', risk_minor: risk })
  if (evaluation.figures === null) return row('S3', false, { key: 'no-facts' })
  const cap = perTradeRiskMinor(guard, evaluation.figures, evaluation.drawdown)
  if (cap === null) return row('S3', false, { key: 'no-facts' })
  return row('S3', risk <= cap, { key: risk <= cap ? 'risk-ok' : 'risk-above', risk_minor: risk, cap_minor: cap })
}

export function s4(facts: SendFacts, risk: number | null): GateRow {
  if (facts.judged === null) return row('S4', false, { key: 'no-facts' })
  const reached = dailyLimitReached(facts.judged)
  if (reached === null) return row('S4', false, { key: 'no-facts' })
  if (reached) return row('S4', false, { key: 'daily-limit-reached' })
  const room = budgetRoom(facts.judged)
  if (room === null) return row('S4', true, { key: 'budget-unset' })
  if (room === 'unknown' || risk === null) return row('S4', false, { key: 'budget-unknown' })
  return row('S4', room >= risk, { key: room >= risk ? 'budget-ok' : 'budget-low', room_minor: room, risk_minor: risk })
}

export function s5(facts: SendFacts, risk: number | null): GateRow {
  if (facts.judged === null) return row('S5', false, { key: 'no-facts' })
  const { facts: guard, evaluation } = facts.judged
  const rooms: { which: PropRoom; room: number | null }[] = []
  if (guard.settings.prop_open_risk_max_bp !== null) rooms.push({ which: 'open-risk', room: openRiskRoomMinor(evaluation.prop) })
  if (guard.settings.prop_daily_dd_max_bp !== null) rooms.push({ which: 'daily', room: evaluation.propDrawdown?.daily?.ceiling?.room_minor ?? null })
  if (guard.settings.prop_total_dd_max_bp !== null) rooms.push({ which: 'total', room: evaluation.propDrawdown?.total?.room_minor ?? null })
  if (rooms.length === 0) return row('S5', true, { key: 'prop-unset' })
  for (const { which, room } of rooms) {
    if (room === null || risk === null) return row('S5', false, { key: 'prop-unknown', which })
    if (room < risk) return row('S5', false, { key: 'prop-low', which, room_minor: room, risk_minor: risk })
  }
  return row('S5', true, { key: 'prop-ok' })
}

export function s6(facts: SendFacts, moment: GateMoment = 'send'): GateRow {
  if (facts.dayEnded) return row('S6', false, { key: 'day-ended' })
  if (facts.judged === null) return row('S6', false, { key: 'no-facts' })
  const mood = moodGateClosed(facts.judged)
  if (mood !== null) return row('S6', false, { key: 'mood-gate', mood })
  const trades = tradesToday(facts.judged)
  if (trades !== null && trades.n === null) return row('S6', false, { key: 'no-facts' })
  if (trades !== null && trades.n !== null && trades.n >= trades.max) return row('S6', false, { key: 'max-trades', n: trades.n, max: trades.max })
  const revenge = revengeUntil(facts.judged)
  if (revenge === 'unknown') return row('S6', false, { key: 'no-facts' })
  if (revenge !== null) return row('S6', false, { key: 'revenge', until_broker_unix: revenge })
  if (outsideHours(facts.judged)) return row('S6', false, { key: 'hours' })
  if (moment === 'send' && expiryOf(facts.judged.facts.brokerNowUnix) === null) return row('S6', false, { key: 'near-rollover' })
  return row('S6', true, { key: 'day-ok' })
}

/**
 * S7 — one order per plan, and none while an alternative of its either/or group has one (R20's groups). **One broker
 * order per plan, ever** (data-integrity-reviewer, M1): once one was placed, the plan is that order's — the sync lends
 * the plan its ticket (D-708) — and a second would leave the first's end closing the plan, or its fill linked wrong.
 */
function s7({ plan, live }: SendFacts): GateRow {
  if (live.some((order) => order.plan_card_id === plan.id)) return row('S7', false, { key: 'plan-live' })
  if (plan.had_order) return row('S7', false, { key: 'plan-placed' })
  if (plan.scenario_group_id !== null && live.some((order) => order.scenario_group_id === plan.scenario_group_id)) return row('S7', false, { key: 'sibling-live' })
  return row('S7', true, { key: 'no-live' })
}

function s8({ judged, heartbeat, login }: SendFacts): GateRow {
  if (judged === null) return row('S8', false, { key: 'guard-stale' })
  if (heartbeat === null || heartbeat.age_ms > HEARTBEAT_FRESH_MS) return row('S8', false, { key: 'heartbeat-stale' })
  if (login === null || heartbeat.beat.login !== login) return row('S8', false, { key: 'wrong-login', login: heartbeat.beat.login })
  if (!heartbeat.beat.enabled) return row('S8', false, { key: 'ea-disabled' })
  // The terminal's «Algo Trading» button (WRAP-3-LIVE item 1, D-761): off, or not said by the EA, is ✖ before the press.
  if (heartbeat.beat.trade_allowed !== true) return row('S8', false, { key: 'algo-off' })
  return row('S8', true, { key: 'healthy', mode: heartbeat.beat.mode, version: heartbeat.beat.version })
}

function s9({ switchOn, tokenSet, login }: SendFacts): GateRow {
  if (!switchOn) return row('S9', false, { key: 'switch-off' })
  if (login === null) return row('S9', false, { key: 'no-login' })
  if (!tokenSet) return row('S9', false, { key: 'no-token' })
  return row('S9', true, { key: 'switch-on' })
}

export interface SendVerdict {
  readonly rows: readonly GateRow[]
  readonly sendable: boolean
  readonly risk_minor: number | null
}

export function sendGates(facts: SendFacts): SendVerdict {
  const risk = planRiskMinor(facts)
  const known = typeof risk === 'number' ? risk : null
  const rows = [s1(facts.plan, facts.today), s2(facts.plan, facts.accountRrMinHundredths), s3(facts, risk), s4(facts, known), s5(facts, known), s6(facts), s7(facts), s8(facts), s9(facts)]
  return { rows, sendable: rows.every((gate) => gate.pass), risk_minor: known }
}
