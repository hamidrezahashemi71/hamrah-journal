import { brokerDayStart, brokerNowUnix, DAY_SECONDS } from '../../shared/broker-day.ts'
import { outcomeOf, type OutcomePlan, type OutcomeStamp } from '../../shared/breakout/outcome.ts'
import { getCardKind } from '../../shared/card-kinds/index.ts'
import { clockBasis, type Measurement } from '../../shared/clock-history.ts'
import type { BreakoutSnapshot } from '../../shared/schemas/breakout.ts'
import { M1_SECONDS, M5_SECONDS } from '../../shared/sp2l/bars.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listUnstampedBreakouts, stampBreakoutOutcome, type BreakoutOutcomeFigures } from '../repository/breakout-snapshots.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getCard } from '../repository/cards.ts'
import type { Watched } from '../signals/pass.ts'
import { readWindow } from '../signals/read.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { firstInputsOf } from './inputs.ts'
import { brokerMomentOf, instantOf } from './moment.ts'

/**
 * **BRK-2's pass** (D-878) — one more on the server's one loop, beside BRK-1's and mounted as it is: once a #plan's broker
 * day is over it stamps what the market did after the save (`shared/breakout/outcome.ts`), once, and writes nothing
 * else anywhere. A stamp is frozen for good, so every rule here is about not stamping too early or from too little:
 *
 * - **Only #plans** — a snapshot taken at the save (`breakout: 'at-save'`, the registry's); a #trade's is never stamped.
 * - **Whatever became of the plan** — withdrawn, swept, missed or taken: what the market did is a fact about his
 *   anticipation. A plan in the bin waits for its restore; a snapshot still pending (BRK-1's waits) is not owed yet.
 * - **Only the login MetaTrader is on**, whose broker's bars these are; any other, and an account with no login yet, wait —
 *   the bars are history, so a late stamp is exact.
 * - **The day's bars final** — MetaTrader printed past its end (`outcomeOf`, the owner's ruling on the reviewer's M1) — and
 *   **the same stamp on two reads 60 to 119 seconds apart, of one unbroken watch** — never two seconds either side of a
 *   minute's turn: a terminal just started, or a laptop just woken, may still be filling its own M1 history (D-875 M3).
 *   A look that is not watching this login, or a read that failed, forgets every first read it held.
 * - **Its instant by an offset measured on or after its date** (D-875 m3); a plan with no R is never stamped.
 * - **One read per symbol, broker day and scale, at most once a minute**, from a week before the earliest moment (the
 *   minute before the save after a holiday's shut market, and ATR's bars) through the minute now forming — at most a
 *   week past the day's end.
 *
 * Never an alert, a toast, a count or a sound — he is not told (the brief); `server/signals/shadow-only.test.ts` holds
 * what this folder may reach.
 */
export interface OutcomePassDeps {
  readonly db: Db
  readonly bars: OhlcBarsSource
  readonly report?: (cause: unknown) => void
}

export interface OutcomePass {
  /** The loop's call: one look at a time, never awaited by the loop. */
  tick(now: Date, watched: Watched | null): void
  /** One look, awaited — what `tick` runs. */
  look(now: Date, watched: Watched | null): Promise<void>
  /** When this run last stamped a plan: the day view re-reads when it moves (S4). Null until it has. */
  changedAt(): string | null
}

interface Owed {
  readonly cardId: string
  readonly plan: OutcomePlan
  readonly symbol: string
  readonly asOf: number
  readonly priceScale: number
  /** The read it shares: its symbol, broker day and scale. */
  readonly group: string
}

const minuteOf = (time: number): number => time - (time % M1_SECONDS)
/** A long holiday's shut market: how far before a save the read reaches for the minute before it (and ATR's 14 bars),
 *  and how far past the day's end for the print that proves the day final — a Friday holiday makes four days. */
const HOLIDAY_SECONDS = 7 * 86_400

export function createOutcomePass(deps: OutcomePassDeps): OutcomePass {
  /** When each read was last asked for, broker clock: once a minute is all a pair of reads needs (the reviewer's note). */
  const readAt = new Map<string, number>()
  /** The stamp each plan was last read to, and when: a stamp needs the same on the next read, 60–119 s later. */
  const lastRead = new Map<string, { readonly at: number; readonly key: string }>()
  /** Plans with no R, or of a kind never stamped: looked at once a run. */
  const never = new Set<string>()
  const said = new Set<string>()
  let changed: string | null = null
  let busy = false

  function say(key: string, message: string, cause?: unknown): void {
    if (said.has(key)) return
    said.add(key)
    ;(deps.report ?? console.error)(new Error(message, { cause }))
  }

  function owedOf(snapshot: BreakoutSnapshot, offsets: readonly Measurement[], brokerNow: number): Owed | null {
    if (never.has(snapshot.card_id)) return null
    const card = getCard(deps.db, snapshot.card_id)
    if (card === null) return null
    if (getCardKind(card.kind).breakout !== 'at-save' || snapshot.price_scale === null || snapshot.brk_level_scaled === null) { never.add(card.id); return null }
    const moment = brokerMomentOf(card, snapshot, offsets)
    if (moment === null || brokerNow < brokerDayStart(moment.asOf) + DAY_SECONDS) return null
    const inputs = firstInputsOf(deps.db, card.id)
    if (inputs?.symbol == null) { never.add(card.id); return null }
    const plan = { direction: inputs.direction, entry_scaled: inputs.entry_scaled, stop_scaled: inputs.stop_scaled, level_scaled: snapshot.brk_level_scaled }
    const group = JSON.stringify([inputs.symbol, brokerDayStart(moment.asOf), snapshot.price_scale])
    return { cardId: card.id, plan, symbol: inputs.symbol, asOf: moment.asOf, priceScale: snapshot.price_scale, group }
  }

  function stamp(cardId: string, figures: BreakoutOutcomeFigures, at: string): void {
    try {
      if (stampBreakoutOutcome(deps.db, cardId, figures)) changed = at
    } catch (cause: unknown) {
      say(cardId, `[breakouts] the outcome of ${cardId} was refused and left unstamped`, cause)
    }
  }

  async function look(now: Date, watched: Watched | null): Promise<void> {
    if (watched === null) { lastRead.clear(); return }
    const account = getAccount(deps.db, watched.accountId)
    const offsets = listOffsetsFor(deps.db, watched.accountId, watched.login)
    const offset = clockBasis(offsets, null)?.storedFrom?.offset_minutes
    if (account?.mt5_account_number !== watched.login || offset === undefined) { lastRead.clear(); return }
    const brokerNow = brokerNowUnix(now, offset)
    const owed = listUnstampedBreakouts(deps.db).filter((snapshot) => snapshot.account_id === account.id)
      .map((snapshot) => owedOf(snapshot, offsets, brokerNow))
      .filter((one): one is Owed => one !== null)
    for (const group of new Set(owed.map((one) => one.group))) {
      if (brokerNow - (readAt.get(group) ?? Number.NEGATIVE_INFINITY) < M1_SECONDS) continue
      readAt.set(group, brokerNow)
      const ofGroup = owed.filter((one) => one.group === group)
      const [first] = ofGroup
      if (first === undefined) continue
      const from = Math.min(...ofGroup.map((one) => one.asOf)) - HOLIDAY_SECONDS
      const dayEnd = brokerDayStart(first.asOf) + DAY_SECONDS
      const read = await readWindow(deps.bars, first.symbol, first.priceScale, from - (from % M5_SECONDS), Math.min(minuteOf(brokerNow), dayEnd + HOLIDAY_SECONDS))
      if (!read.ok) {
        // Another scale than the plan's prices were read at: nothing is converted, so it waits — said once.
        if (read.misScaled === true) say(group, `[breakouts] ${first.symbol} is priced at another scale than its plans' — their outcomes wait`)
        for (const one of ofGroup) lastRead.delete(one.cardId)
        continue
      }
      for (const one of ofGroup) {
        const reading = outcomeOf({ plan: one.plan, asOf: one.asOf, m1: read.bars })
        if (reading.state === 'never') { never.add(one.cardId); continue }
        const figures = reading.state === 'stamp' ? figuresOf(reading.stamp, offsets) : null
        if (figures === null || getCard(deps.db, one.cardId) === null) { lastRead.delete(one.cardId); continue } // a card binned meanwhile waits
        const key = JSON.stringify(figures)
        const before = lastRead.get(one.cardId)
        const apart = before === undefined ? null : brokerNow - before.at
        if (before?.key === key && apart !== null && apart >= M1_SECONDS && apart < 2 * M1_SECONDS) {
          lastRead.delete(one.cardId)
          stamp(one.cardId, figures, nowIsoWithOffset(now))
        } else if (before?.key !== key || (apart !== null && apart >= M1_SECONDS)) {
          lastRead.set(one.cardId, { at: brokerNow, key }) // a first read — or one too old to agree with: this one is the first
        }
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

/** The stamp as its row holds it — null while its instant's broker date has no clock measured on or after it. */
function figuresOf(stamp: OutcomeStamp, offsets: readonly Measurement[]): BreakoutOutcomeFigures | null {
  const at = instantOf(stamp.decidedAt, offsets)
  if (at === null) return null
  return { brk_outcome: stamp.brk_outcome, brk_outcome_at: at, brk_mfe_r_hundredths: stamp.brk_mfe_r_hundredths, brk_atr_at_stamp_scaled: stamp.brk_atr_at_stamp_scaled }
}
