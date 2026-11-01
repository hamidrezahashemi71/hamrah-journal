import { brokerNowUnix } from '../../shared/broker-day.ts'
import { BREAKOUT_RULES, rowsWhenReady } from '../../shared/breakout/rules.ts'
import { breakoutOf, type BreakoutInput } from '../../shared/breakout/snapshot.ts'
import { getCardKind } from '../../shared/card-kinds/index.ts'
import { clockBasis, type Measurement } from '../../shared/clock-history.ts'
import { currenciesOf, minutesFromNearestRelease } from '../../shared/news/calendar.ts'
import { NO_FIGURES, type BreakoutFigures, type BreakoutSnapshot } from '../../shared/schemas/breakout.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { M1_SECONDS, M5_SECONDS } from '../../shared/sp2l/bars.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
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
import { createAgreement } from './agree.ts'
import { firstInputsOf, type FirstInputs } from './inputs.ts'
import { brokerMomentOf } from './moment.ts'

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
 * - **Never before MetaTrader printed past the moment's bar** (`rowsWhenReady`) — a print, never a quiet clock — and
 *   **the same figures on two reads 60 to 119 seconds apart, of one unbroken watch**, on the host's clock (`agree.ts`,
 *   BRK-2's standard, D-880): a terminal just started or reconnected may still be filling its own history. A look that
 *   is not watching this login, or a read that failed, forgets every first read it held.
 * - **All-NULL** for a card with no first values (D-866's rule), no symbol, or one MetaTrader prices at another scale
 *   than the journal's (unpriced); NULL figure by figure for whatever else is missing (`breakoutOf`).
 * - One read per symbol at most once a minute, from three days before the oldest moment; a row the schema refuses is
 *   said once and skipped, never stopping the rest (D-859's lesson).
 *
 * Never an alert, a toast, an order or a weight — `server/signals/shadow-only.test.ts` holds what this folder may reach.
 */
export interface BreakoutPassDeps {
  readonly db: Db
  readonly bars: OhlcBarsSource
  readonly calendar: CalendarSource
  /** The host's own clock, in ms — what times the pair of reads (`agree.ts`): `Date.now` in his journal, the real one in SIM. */
  readonly hostNowMs: () => number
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
/** A row MetaTrader has printed nothing past for a week is said once — it waits for a print, never a clock (D-880). */
const LONG_WAIT_SECONDS = 7 * 86_400

export function createBreakoutPass(deps: BreakoutPassDeps): BreakoutPass {
  /** Each symbol's last read, and the figures each row was first read to: a fill needs the same twice (D-875, D-880). */
  const agreement = createAgreement()
  const refused = new Set<string>()
  const waitingSaid = new Set<string>()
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
    const moment = brokerMomentOf(card, snapshot, offsets)
    if (moment === null) return 'wait'
    return { snapshot, card, inputs: { ...inputs, symbol }, ...moment, priceScale: instrument.price_scale }
  }

  async function look(now: Date, watched: Watched | null): Promise<void> {
    if (watched === null) { agreement.unwatched(); return }
    const account = getAccount(deps.db, watched.accountId)
    const offsets = listOffsetsFor(deps.db, watched.accountId, watched.login)
    const offset = clockBasis(offsets, null)?.storedFrom?.offset_minutes
    if (account?.mt5_account_number !== watched.login || offset === undefined) { agreement.unwatched(); return }
    const at = nowIsoWithOffset(now)
    const brokerNow = brokerNowUnix(now, offset)
    const hostMs = deps.hostNowMs()
    const owed = listPendingBreakouts(deps.db).filter((snapshot) => snapshot.account_id === account.id)
      .map((snapshot) => owedOf(snapshot, offsets, at))
      .filter((one): one is Owed => one !== null && one !== 'wait' && one.asOf <= brokerNow)
    for (const symbol of new Set(owed.map((one) => one.inputs.symbol))) {
      if (!agreement.mayRead(symbol, hostMs)) continue
      const ofSymbol = owed.filter((one) => one.inputs.symbol === symbol)
      const oldest = Math.min(...ofSymbol.map((one) => one.asOf)) - BREAKOUT_RULES.lookbackSeconds
      const read = await readWindow(deps.bars, symbol, ofSymbol[0]?.priceScale ?? 0, oldest - (oldest % M5_SECONDS), minuteOf(brokerNow))
      // Another scale than the journal's is unpriced: all-NULL, as the brief says. Any other failure waits a minute.
      if (!read.ok && read.misScaled === true) { for (const one of ofSymbol) fill(one.card.id, NO_FIGURES, null, at); continue }
      if (!read.ok) { for (const one of ofSymbol) agreement.forget(one.card.id); continue }
      const calendar = deps.calendar.of(watched.login)
      for (const one of ofSymbol) {
        const moment = rowsWhenReady(read.bars, one.asOf)
        // Not printed past its bar yet, or put in the bin meanwhile: it waits, and this read said nothing of it.
        if (moment.state === 'wait' || getCard(deps.db, one.card.id) === null) {
          agreement.forget(one.card.id)
          if (moment.state === 'wait' && brokerNow - one.asOf > LONG_WAIT_SECONDS && !waitingSaid.has(one.card.id)) {
            waitingSaid.add(one.card.id)
            ;(deps.report ?? console.error)(new Error(`[breakouts] the snapshot of ${one.card.id} still waits: MetaTrader has printed no ${symbol} minute past its moment in a week`))
          }
          continue
        }
        const figures = breakoutOf({
          card: { direction: one.inputs.direction, entry_scaled: one.inputs.entry_scaled, stop_scaled: one.inputs.stop_scaled },
          barrier: barrierOf(deps.db, one.card, one.inputs),
          rows: moment.rows,
          asOf: one.asOf,
          newsMinutes: calendar === null ? null : minutesFromNearestRelease(calendar, currenciesOf(symbol), one.asOf),
        })
        if (agreement.agrees(one.card.id, JSON.stringify([figures, one.asOfIso, one.priceScale]), hostMs)) fill(one.card.id, figures, one.priceScale, at, one.asOfIso)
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
 * **The level the card names** (D-868): a card of a kind recorded from a plan (`linkedFrom`, the #trade) takes its plan's
 * entry as first saved — the plan its record, or the sync's fill of its deal, links — else looks for a swing; any other
 * (the #plan) its own entry as first saved.
 */
function barrierOf(db: Db, card: Card, inputs: FirstInputs): BreakoutInput['barrier'] {
  if (getCardKind(card.kind).linkedFrom === null) return { from: 'PLAN_ENTRY', entry: inputs.entry_scaled }
  if (card.from_plan_card_id === null) return { from: 'SWING' }
  return { from: 'PLAN_ENTRY', entry: firstInputsOf(db, card.from_plan_card_id)?.entry_scaled ?? null }
}
