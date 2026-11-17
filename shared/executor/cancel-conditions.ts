import { brokerDayStart } from '../broker-day.ts'
import { QUOTE_MAX_AGE_SECONDS } from '../quote.ts'
import type { JournalInstance } from '../sim/instance.ts'
import { expiryOf } from './day-gates.ts'
import type { ExpiryKind } from './expiry-report.ts'
import type { CancelWhen, Heartbeat } from './protocol.ts'
import { HEARTBEAT_FRESH_MS } from './send-gates.ts'

/**
 * **When his pending order is cancelled — the conditions he sets at the send** (UX-10C, D-1016; his rulings of
 * 2026-11-17). Pure: the server reads the facts and the clock, this judges them, the client words the rows.
 *
 * - **A time, always** — today's rule by default (`expiryOf`: the send + 60 min, capped at the broker's midnight − 15)
 *   and **never later than it** (scope-warden's cut: a later time changes what counts as a live order). Minutes from
 *   now, or an HH:MM on the broker's clock (his Q1). An HH:MM at or before now is refused, **never moved to tomorrow**;
 *   under `MIN_CANCEL_SECONDS` is refused (the request may wait 30 s for the EA — data-integrity-reviewer's minor).
 * - **A Bid level, optionally**, watched by the EA (1.02) — it compares the Bid, as the chart draws (his Q1 of UX-10).
 *   The side it waits on is **fixed here, at the send**, from the Bid now: above it, GE; below, LE. A level the order's
 *   own fill would cross first is refused: **dead** (the Bid reaches it before the entry can fill, so the order never
 *   fills) or **beyond the entry** (the order fills first, so it never cancels). Only these two direction rules
 *   (scope-warden). The EA must be 1.02 or later and running, and the Bid fresh — a ✖, never a condition dropped (M4).
 * - **How the time is kept** — the EA's report for the symbol (his Q2): the broker's own (SPECIFIED), the EA's with the
 *   day's end as the backstop (DAY), the EA's alone (GTC), or not known. Said, never a ✖.
 */
export const MIN_CANCEL_SECONDS = 5 * 60
/** The first EA that watches a price (UX-10C) — compared as two integers, never as text (M3). */
export const PRICE_EA_VERSION = [1, 2] as const

export type CancelTimeChoice =
  | { readonly by: 'rule' }
  | { readonly by: 'minutes'; readonly minutes: number }
  | { readonly by: 'until'; readonly clock: string }

export type ConditionReason =
  | { readonly key: 'time-ok'; readonly expires_broker_unix: number; readonly minutes: number }
  | { readonly key: 'time-before-now'; readonly clock: string }
  | { readonly key: 'time-too-soon'; readonly min_minutes: number }
  | { readonly key: 'time-after-cap'; readonly cap_broker_unix: number }
  | { readonly key: 'time-near-rollover' } | { readonly key: 'time-no-clock' }
  | { readonly key: 'price-ok'; readonly when: CancelWhen; readonly level_scaled: number }
  | { readonly key: 'price-ea-old'; readonly version: string | null }
  | { readonly key: 'price-ea-off' } | { readonly key: 'price-no-bid' }
  | { readonly key: 'price-at-bid' | 'price-dead' | 'price-beyond'; readonly level_scaled: number }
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
}

export interface ConditionFacts {
  /** Now on the broker's clock; null when the account's clock was never measured. */
  readonly brokerNowUnix: number | null
  readonly time: CancelTimeChoice
  /** None asked; asked and judged; or asked of a plan with no side or entry — not sendable, its row S1's (M4: never dropped). */
  readonly price: PriceFacts | 'unjudged' | null
  readonly expiry_kind: ExpiryKind | null
}

export interface ConditionVerdict {
  readonly rows: readonly ConditionRow[]
  readonly sendable: boolean
  readonly expiry_unix: number | null
  readonly cancel: { readonly level_scaled: number; readonly when: CancelWhen } | null
  readonly expiry_kind: ExpiryKind | null
}

const timeRow = (pass: boolean, reason: ConditionReason): ConditionRow => ({ condition: 'time', pass, reason })
const priceRow = (pass: boolean, reason: ConditionReason): ConditionRow => ({ condition: 'price', pass, reason })

/** The time he chose, on the broker's clock, judged against now and today's rule. */
export function cancelTimeOf(brokerNowUnix: number | null, choice: CancelTimeChoice): { row: ConditionRow; expiry_unix: number | null } {
  if (brokerNowUnix === null) return { row: timeRow(false, { key: 'time-no-clock' }), expiry_unix: null }
  const cap = expiryOf(brokerNowUnix)
  if (cap === null) return { row: timeRow(false, { key: 'time-near-rollover' }), expiry_unix: null }
  let expiry = cap
  if (choice.by === 'minutes') expiry = brokerNowUnix + choice.minutes * 60
  if (choice.by === 'until') {
    const [hours = 0, minutes = 0] = choice.clock.split(':').map(Number)
    expiry = brokerDayStart(brokerNowUnix) + hours * 3600 + minutes * 60
    if (expiry <= brokerNowUnix) return { row: timeRow(false, { key: 'time-before-now', clock: choice.clock }), expiry_unix: null }
  }
  if (expiry - brokerNowUnix < MIN_CANCEL_SECONDS) return { row: timeRow(false, { key: 'time-too-soon', min_minutes: MIN_CANCEL_SECONDS / 60 }), expiry_unix: null }
  if (expiry > cap) return { row: timeRow(false, { key: 'time-after-cap', cap_broker_unix: cap }), expiry_unix: null }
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
  const time = cancelTimeOf(facts.brokerNowUnix, facts.time)
  const price = facts.price === null || facts.price === 'unjudged' ? null : priceConditionOf(facts.price)
  const keeping: ConditionRow = { condition: 'kind', pass: true, reason: { key: 'kind', kind: facts.expiry_kind } }
  const rows = [time.row, ...(price === null ? [] : [price.row]), keeping]
  return {
    rows,
    sendable: facts.price !== 'unjudged' && rows.every((row) => row.pass),
    expiry_unix: time.expiry_unix,
    cancel: price?.cancel ?? null,
    expiry_kind: facts.expiry_kind,
  }
}
