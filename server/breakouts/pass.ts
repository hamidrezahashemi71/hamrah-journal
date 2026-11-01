import { occurredAtFor } from '../../shared/broker-clock.ts'
import { brokerDayOfUnix, brokerNowUnix } from '../../shared/broker-day.ts'
import { BREAKOUT_RULES, rowsWhenReady } from '../../shared/breakout/rules.ts'
import { breakoutOf, type BreakoutInput } from '../../shared/breakout/snapshot.ts'
import { getCardKind } from '../../shared/card-kinds/index.ts'
import { clockBasis, offsetFor, type Measurement } from '../../shared/clock-history.ts'
import { currenciesOf, minutesFromNearestRelease } from '../../shared/news/calendar.ts'
import { NO_FIGURES, type BreakoutFigures, type BreakoutSnapshot } from '../../shared/schemas/breakout.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { M1_SECONDS, M5_SECONDS } from '../../shared/sp2l/bars.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import { brokerSecondsOf } from '../../shared/trade-stamps/broker-wall.ts'
import type { Db } from '../db/connection.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import { getAccount } from '../repository/accounts.ts'
import { fillBreakout, listPendingBreakouts } from '../repository/breakout-snapshots.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getCard } from '../repository/cards.ts'
import { getInstrument } from '../repository/instruments.ts'
import type { Watched } from '../signals/pass.ts'
import { readWindow } from '../signals/read.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { firstInputsOf, type FirstInputs } from './inputs.ts'

/**
 * **BRK-1's pass** (D-872) — one more on the server's one loop (D-386), beside the condition engine and mounted as it is,
 * so it runs wherever that does: it fills each pending breakout snapshot once, from MetaTrader's bars, the recorder's
 * calendar and the clock, and writes nothing else anywhere. A filled row is frozen for good, so every rule here is about
 * not filling too early:
 *
 * - **Only the login MetaTrader is on** — whose broker's bars these are. Every other card waits, an account with no login
 *   yet included (the owner's ruling, D-875): its moment is frozen and the bars are history, so a late fill is exact.
 * - **A #trade at MetaTrader's own entry stamp**: one he typed waits until the sync fills its broker stamp (the owner's
 *   ruling, D-875) — never the form's minute — and its moment becomes that stamp.
 * - **A broker clock measured on or after the moment's broker date** — never an offset from before a DST change.
 * - **Never before the market printed past the moment's bar** (`rowsWhenReady`), and **the same figures on two reads a
 *   broker minute apart** — a terminal just started or reconnected may still be filling its own history.
 * - **All-NULL** for a card with no first values (D-866's rule), no symbol, or one MetaTrader prices at another scale
 *   than the journal's (unpriced); NULL figure by figure for whatever else is missing (`breakoutOf`).
 * - One read per symbol, from three days before the oldest moment; a failed read is tried the next broker minute; a row
 *   the schema refuses is said once and skipped, never stopping the rest (D-859's lesson).
 *
 * Never an alert, a toast, an order or a weight — `server/signals/shadow-only.test.ts` holds what this folder may reach.
 */
export interface BreakoutPassDeps {
  readonly db: Db
  readonly bars: OhlcBarsSource
  readonly calendar: CalendarSource
  readonly report?: (cause: unknown) => void
}

export interface BreakoutPass {
  /** The loop's call: one look at a time, never awaited by the loop. */
  tick(now: Date, watched: Watched | null): void
  /** One look, awaited — what `tick` runs. */
  look(now: Date, watched: Watched | null): Promise<void>
  /** When this run last filled a snapshot: the day view re-reads when it moves (S4). Null until it has. */
  changedAt(): string | null
}

interface Owed {
  readonly snapshot: BreakoutSnapshot
  readonly card: Card
  readonly inputs: FirstInputs & { readonly symbol: string }
  readonly asOf: number
  readonly asOfIso: string
  readonly priceScale: number
}

const minuteOf = (time: number): number => time - (time % M1_SECONDS)

export function createBreakoutPass(deps: BreakoutPassDeps): BreakoutPass {
  const failedAt = new Map<string, number>()
  /** The figures each row was last read to, and in which broker minute: a fill needs the same twice (D-875). */
  const lastRead = new Map<string, { readonly minute: number; readonly key: string }>()
  const refused = new Set<string>()
  let changed: string | null = null
  let busy = false

  function fill(cardId: string, figures: BreakoutFigures, priceScale: number | null, at: string, asOfIso?: string): void {
    try {
      if (fillBreakout(deps.db, cardId, figures, priceScale, at, asOfIso)) changed = at
    } catch (cause: unknown) {
      if (refused.has(cardId)) return
      refused.add(cardId)
      ;(deps.report ?? console.error)(new Error(`[breakouts] the snapshot of ${cardId} was refused and left pending`, { cause }))
    }
  }

  function owedOf(snapshot: BreakoutSnapshot, offsets: readonly Measurement[], at: string): Owed | 'wait' | null {
    const card = getCard(deps.db, snapshot.card_id)
    if (card === null) return 'wait'
    const inputs = firstInputsOf(deps.db, card.id)
    const symbol = inputs?.symbol ?? null
    const instrument = symbol === null ? null : getInstrument(deps.db, card.account_id, symbol)
    if (inputs === null || symbol === null || instrument === null) { fill(card.id, NO_FIGURES, null, at); return null }
    const moment = momentOf(card, snapshot, offsets)
    if (moment === null) return 'wait'
    return { snapshot, card, inputs: { ...inputs, symbol }, ...moment, priceScale: instrument.price_scale }
  }

  async function look(now: Date, watched: Watched | null): Promise<void> {
    if (watched === null) return
    const account = getAccount(deps.db, watched.accountId)
    const offsets = listOffsetsFor(deps.db, watched.accountId, watched.login)
    const offset = clockBasis(offsets, null)?.storedFrom?.offset_minutes
    if (account?.mt5_account_number !== watched.login || offset === undefined) return
    const at = nowIsoWithOffset(now)
    const brokerNow = brokerNowUnix(now, offset)
    const owed = listPendingBreakouts(deps.db).filter((snapshot) => snapshot.account_id === account.id)
      .map((snapshot) => owedOf(snapshot, offsets, at))
      .filter((one): one is Owed => one !== null && one !== 'wait' && one.asOf <= brokerNow)
    for (const symbol of new Set(owed.map((one) => one.inputs.symbol))) {
      if (failedAt.get(symbol) === minuteOf(brokerNow)) continue
      const ofSymbol = owed.filter((one) => one.inputs.symbol === symbol)
      const oldest = Math.min(...ofSymbol.map((one) => one.asOf)) - BREAKOUT_RULES.lookbackSeconds
      const read = await readWindow(deps.bars, symbol, ofSymbol[0]?.priceScale ?? 0, oldest - (oldest % M5_SECONDS), minuteOf(brokerNow))
      // Another scale than the journal's is unpriced: all-NULL, as the brief says. Any other failure waits a minute.
      if (!read.ok && read.misScaled === true) { for (const one of ofSymbol) fill(one.card.id, NO_FIGURES, null, at); continue }
      if (!read.ok) { failedAt.set(symbol, minuteOf(brokerNow)); continue }
      const calendar = deps.calendar.of(watched.login)
      for (const one of ofSymbol) {
        const moment = rowsWhenReady(read.bars, one.asOf, brokerNow)
        if (moment.state === 'wait' || getCard(deps.db, one.card.id) === null) continue // a card put in the bin meanwhile waits
        const figures = breakoutOf({
          card: { direction: one.inputs.direction, entry_scaled: one.inputs.entry_scaled, stop_scaled: one.inputs.stop_scaled },
          barrier: barrierOf(deps.db, one.card, one.inputs),
          rows: moment.rows,
          asOf: one.asOf,
          newsMinutes: calendar === null ? null : minutesFromNearestRelease(calendar, currenciesOf(symbol), one.asOf),
        })
        const key = JSON.stringify([figures, one.asOfIso, one.priceScale])
        const before = lastRead.get(one.card.id)
        if (before === undefined || before.key !== key || before.minute === minuteOf(brokerNow)) {
          if (before?.key !== key) lastRead.set(one.card.id, { minute: minuteOf(brokerNow), key })
          continue
        }
        lastRead.delete(one.card.id)
        fill(one.card.id, figures, one.priceScale, at, one.asOfIso)
      }
    }
  }

  return {
    tick(now, watched) {
      if (busy) return
      busy = true
      void look(now, watched)
        .catch((cause: unknown) => { (deps.report ?? console.error)(cause) })
        .finally(() => { busy = false })
    },
    look,
    changedAt: () => changed,
  }
}

/**
 * **The moment, on the broker's clock — or null while it cannot be known yet.** A kind whose moment is its entry (the
 * #trade) is read at MetaTrader's own stamp, exactly, and waits for it; any other at its stored instant, placed by the
 * offset of its own broker date. Either way the clock must have been measured on or after that date.
 */
function momentOf(card: Card, snapshot: BreakoutSnapshot, offsets: readonly Measurement[]): { readonly asOf: number; readonly asOfIso: string } | null {
  const [first, ...rest] = offsets
  if (first === undefined) return null
  const atEntry = getCardKind(card.kind).breakout === 'at-entry'
  if (atEntry && card.mt5_broker_time === null) return null
  const asOf = brokerSecondsOf({ occurred_at: snapshot.as_of, mt5_broker_time: atEntry ? card.mt5_broker_time : null }, offsets)
  if (asOf === null || !offsets.some((measured) => measured.broker_day >= brokerDayOfUnix(asOf))) return null
  return { asOf, asOfIso: atEntry ? occurredAtFor(asOf, offsetFor(asOf, [first, ...rest]).offset_minutes) : snapshot.as_of }
}

/**
 * **The level the card names** (D-868): a card of a kind recorded from a plan (`linkedFrom`, the #trade) takes its plan's
 * entry as first saved — the plan its record, or the sync's fill of its deal, links — else looks for a swing; any other
 * (the #plan) its own entry as first saved.
 */
function barrierOf(db: Db, card: Card, inputs: FirstInputs): BreakoutInput['barrier'] {
  if (getCardKind(card.kind).linkedFrom === null) return { from: 'PLAN_ENTRY', entry: inputs.entry_scaled }
  if (card.from_plan_card_id === null) return { from: 'SWING' }
  return { from: 'PLAN_ENTRY', entry: firstInputsOf(db, card.from_plan_card_id)?.entry_scaled ?? null }
}
