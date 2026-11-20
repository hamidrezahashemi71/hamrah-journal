import { brokerStampIso } from '../broker-clock.ts'
import { brokerDayStart } from '../broker-day.ts'
import { QUOTE_MAX_AGE_SECONDS } from '../quote.ts'
import type { JournalInstance } from '../sim/instance.ts'
import { dayEndOf, expiryOf } from './day-gates.ts'
import type { ExpiryKind } from './expiry-report.ts'
import { lifeWarnings, type LifeFacts, type LifeWarning } from './life-warnings.ts'
import type { CancelWhen, Heartbeat } from './protocol.ts'
import { HEARTBEAT_FRESH_MS } from './send-gates.ts'

/**
 * **When his pending order is cancelled — the conditions he sets at the send** (UX-10C, D-1016; his rulings of
 * 2026-11-17). Pure: the server reads the facts and the clock, this judges them, the client words the rows.
 *
 * - **A time, always** — today's rule by default (`expiryOf`: the send + 60 min) and **his up to the broker day's end**
 *   (`dayEndOf`, midnight − 15: an order never runs into the next day). The 60-minute ceiling is gone (UX-11A2 item 6,
 *   his ruling of 2026-11-19 12:33, D-1034 — superseding D-1016's "never later"); each order carries its own end
 *   (`expires_at`, 0078), so a live order is still told by its own time. Minutes from now, or an HH:MM on the broker's
 *   clock (his Q1). An HH:MM at or before now is refused, **never moved to tomorrow**;
 *   under `MIN_CANCEL_SECONDS` is refused (the request may wait 30 s for the EA — data-integrity-reviewer's minor).
 * - **A Bid level, optionally**, watched by the EA (1.02) — it compares the Bid, as the chart draws (his Q1 of UX-10).
 *   The side it waits on is **fixed here, at the send**, from the Bid now: above it, GE; below, LE. A level the order's
 *   own fill would cross first is refused: **dead** (the Bid reaches it before the entry can fill, so the order never
 *   fills) or **beyond the entry** (the order fills first, so it never cancels). Only these two direction rules
 *   (scope-warden). The EA must be 1.02 or later and running, and the Bid fresh — a ✖, never a condition dropped (M4).
 * - **How the time is kept** — the EA's report for the symbol (his Q2): the broker's own (SPECIFIED), the EA's with the
 *   day's end as the backstop (DAY), the EA's alone (GTC), or not known. Said, never a ✖.
 * - **What the life runs into** — a news window, past his allowed hours (`lifeWarnings`): ⚠ rows beside the verdict,
 *   never in it — `sendable` does not read them.
 */
export const MIN_CANCEL_SECONDS = 5 * 60
/** The first EA that watches a price (UX-10C) — compared as two integers, never as text (M3). */
export const PRICE_EA_VERSION = [1, 2] as const

export type CancelTimeChoice =
  | { readonly by: 'rule' }
  | { readonly by: 'minutes'; readonly minutes: number }
  | { readonly by: 'until'; readonly clock: string }
  /** One broker instant, fixed at his press — the second half of a change of conditions (UX-11A2 item 11, D-1036). */
  | { readonly by: 'at'; readonly broker_unix: number }

export type ConditionReason =
  | { readonly key: 'time-ok'; readonly expires_broker_unix: number; readonly minutes: number }
  | { readonly key: 'time-before-now'; readonly clock: string }
  | { readonly key: 'time-too-soon'; readonly min_minutes: number }
  | { readonly key: 'time-after-day'; readonly day_end_broker_unix: number }
  | { readonly key: 'time-near-rollover' } | { readonly key: 'time-no-clock' }
  | { readonly key: 'price-ok'; readonly when: CancelWhen; readonly level_scaled: number }
  | { readonly key: 'price-ea-old'; readonly version: string | null }
  | { readonly key: 'price-ea-off' } | { readonly key: 'price-no-bid' }
  | { readonly key: 'price-at-bid' | 'price-dead' | 'price-beyond' | 'price-side-moved'; readonly level_scaled: number }
  | { readonly key: 'kind'; readonly kind: ExpiryKind | null }

export interface ConditionRow {
  readonly condition: 'time' | 'price' | 'kind'
  readonly pass: boolean
  readonly reason: ConditionReason
}

/** Judged only for a plan with a side and an entry — one without is refused by S1, and its price is not judged at all. */
export interface PriceFacts {
  readonly level_scaled: number
  readonly side: 'BUY' | 'SELL'
  readonly entry_scaled: number
  /** SIM is not offered a price (scope-warden's cut): refused under the EA's row, never worded as SIM. */
  readonly instance: JournalInstance
  readonly heartbeat: { readonly beat: Heartbeat; readonly age_ms: number } | null
  /** MetaTrader's Bid and Ask for the plan's symbol, at its scale, and how old they are now; null when none was read. */
  readonly quote: { readonly bid_scaled: number; readonly ask_scaled: number; readonly age_seconds: number } | null
  /**
   * The side his level was judged on at his press, when this send is the second half of a change of conditions (item 11):
   * the Bid crossed it meanwhile, the same level would cancel on the other side — refused, never sent as another condition.
   */
  readonly expect_when?: CancelWhen | null
}

export interface ConditionFacts {
  /** Now on the broker's clock; null when the account's clock was never measured. */
  readonly brokerNowUnix: number | null
  readonly time: CancelTimeChoice
  /** None asked; asked and judged; or asked of a plan with no side or entry — not sendable, its row S1's (M4: never dropped). */
  readonly price: PriceFacts | 'unjudged' | null
  readonly expiry_kind: ExpiryKind | null
  /** What the order's life may run into (item 6): the day's news windows of its symbol, his allowed hours. */
  readonly life: LifeFacts
  /** Seconds a change of conditions waits between its press and its second send (item 11) — added to the minimum. */
  readonly reserve_seconds?: number
}

export interface ConditionVerdict {
  readonly rows: readonly ConditionRow[]
  readonly sendable: boolean
  readonly expiry_unix: number | null
  readonly cancel: { readonly level_scaled: number; readonly when: CancelWhen } | null
  readonly expiry_kind: ExpiryKind | null
  /** ⚠ rows for the time he chose — never a refusal, so never read by `sendable` (item 6). Empty while the time is refused. */
  readonly warnings: readonly LifeWarning[]
}

const timeRow = (pass: boolean, reason: ConditionReason): ConditionRow => ({ condition: 'time', pass, reason })
const priceRow = (pass: boolean, reason: ConditionReason): ConditionRow => ({ condition: 'price', pass, reason })

/** The time he chose, on the broker's clock, judged against now and the broker day's end. */
export function cancelTimeOf(brokerNowUnix: number | null, choice: CancelTimeChoice, reserveSeconds = 0): { row: ConditionRow; expiry_unix: number | null } {
  if (brokerNowUnix === null) return { row: timeRow(false, { key: 'time-no-clock' }), expiry_unix: null }
  const end = dayEndOf(brokerNowUnix)
  const rule = expiryOf(brokerNowUnix)
  if (end === null || rule === null) return { row: timeRow(false, { key: 'time-near-rollover' }), expiry_unix: null }
  let expiry = rule
  if (choice.by === 'minutes') expiry = brokerNowUnix + choice.minutes * 60
  if (choice.by === 'at') {
    expiry = choice.broker_unix
    if (expiry <= brokerNowUnix) return { row: timeRow(false, { key: 'time-before-now', clock: brokerStampIso(expiry).slice(11, 16) }), expiry_unix: null }
  }
  if (choice.by === 'until') {
    const [hours = 0, minutes = 0] = choice.clock.split(':').map(Number)
    expiry = brokerDayStart(brokerNowUnix) + hours * 3600 + minutes * 60
    if (expiry <= brokerNowUnix) return { row: timeRow(false, { key: 'time-before-now', clock: choice.clock }), expiry_unix: null }
  }
  // A change of conditions keeps its own wait on top (`reserveSeconds`, item 11): what its press takes, its second send takes too.
  const least = MIN_CANCEL_SECONDS + reserveSeconds
  if (expiry - brokerNowUnix < least) return { row: timeRow(false, { key: 'time-too-soon', min_minutes: Math.ceil(least / 60) }), expiry_unix: null }
  if (expiry > end) return { row: timeRow(false, { key: 'time-after-day', day_end_broker_unix: end }), expiry_unix: null }
  return { row: timeRow(true, { key: 'time-ok', expires_broker_unix: expiry, minutes: Math.floor((expiry - brokerNowUnix) / 60) }), expiry_unix: expiry }
}

/** `1.02` and later, as two integers: `1.10` is later than `1.9`. Anything that is not two integers is not later. */
export function watchesPrice(version: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})$/.exec(version)
  if (match === null) return false
  const [major, minor] = [Number(match[1]), Number(match[2])]
  return major > PRICE_EA_VERSION[0] || (major === PRICE_EA_VERSION[0] && minor >= PRICE_EA_VERSION[1])
}

/** The Bid level, judged: who watches it, the Bid now, and the side the order's own fill comes from. */
export function priceConditionOf(facts: PriceFacts): { row: ConditionRow; cancel: ConditionVerdict['cancel'] } {
  const refused = (reason: ConditionReason) => ({ row: priceRow(false, reason), cancel: null })
  const { heartbeat, quote, level_scaled: level } = facts
  if (facts.instance === 'SIM') return refused({ key: 'price-ea-old', version: heartbeat?.beat.version ?? null })
  if (heartbeat === null || heartbeat.age_ms > HEARTBEAT_FRESH_MS) return refused({ key: 'price-ea-off' })
  if (!watchesPrice(heartbeat.beat.version)) return refused({ key: 'price-ea-old', version: heartbeat.beat.version })
  if (quote === null || quote.age_seconds > QUOTE_MAX_AGE_SECONDS) return refused({ key: 'price-no-bid' })
  const { bid_scaled: bid, ask_scaled: ask } = quote
  if (level === bid) return refused({ key: 'price-at-bid', level_scaled: level })
  const when: CancelWhen = level > bid ? 'GE' : 'LE'
  // The order's entry is above the market or below it, as the EA will choose its type (a buy against the Ask, a sell the Bid).
  const entryAbove = facts.side === 'BUY' ? facts.entry_scaled > ask : facts.entry_scaled > bid
  if (facts.expect_when != null && facts.expect_when !== when) return refused({ key: 'price-side-moved', level_scaled: level })
  if ((when === 'GE') === entryAbove) {
    // The Bid at which the order fills: a buy fills on the Ask, a spread above the Bid.
    const fillBid = facts.side === 'BUY' ? facts.entry_scaled - (ask - bid) : facts.entry_scaled
    const dead = when === 'GE' ? level <= fillBid : level >= fillBid
    return refused({ key: dead ? 'price-dead' : 'price-beyond', level_scaled: level })
  }
  return { row: priceRow(true, { key: 'price-ok', when, level_scaled: level }), cancel: { level_scaled: level, when } }
}

/** Every condition of one send, judged at one moment — what the dialog shows and what the send re-judges (M4). */
export function cancelConditions(facts: ConditionFacts): ConditionVerdict {
  const time = cancelTimeOf(facts.brokerNowUnix, facts.time, facts.reserve_seconds ?? 0)
  const price = facts.price === null || facts.price === 'unjudged' ? null : priceConditionOf(facts.price)
  const keeping: ConditionRow = { condition: 'kind', pass: true, reason: { key: 'kind', kind: facts.expiry_kind } }
  const rows = [time.row, ...(price === null ? [] : [price.row]), keeping]
  return {
    rows,
    sendable: facts.price !== 'unjudged' && rows.every((row) => row.pass),
    expiry_unix: time.expiry_unix,
    cancel: price?.cancel ?? null,
    expiry_kind: facts.expiry_kind,
    warnings: facts.brokerNowUnix === null || time.expiry_unix === null ? [] : lifeWarnings(facts.brokerNowUnix, time.expiry_unix, facts.life),
  }
}
