import { brokerDayOfUnix, brokerDayStart, brokerNowUnix, DAY_SECONDS } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { outcomesDue, provenDays, unwalkable } from '../../shared/edge-health/outcome-days.ts'
import type { WithheldReason } from '../../shared/edge-health/shadow.ts'
import { SignalShadowOutcomeSchema, type SignalShadowOutcome } from '../../shared/schemas/edge-health.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getInstrument } from '../repository/instruments.ts'
import { addShadowOutcome } from '../repository/signal-shadow-outcomes.ts'
import { listSignalsWithoutOutcome } from '../repository/signals.ts'
import type { Watched } from '../signals/pass.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { CHUNK_DAYS, MAX_CHUNKS, readDays } from './read.ts'
import { shadowRowsOf } from './shadow-rows.ts'

/**
 * **The daily outcomes pass** (SIG-HIST-1, D-1073; the owner's plan-mode ruling Q1 of 2026-11-22: at the day's close) —
 * every shadow signal's outcome, kept up by the journal by **the same rule** that wrote the first 66 rows: `shadowRowsOf`
 * → `shadowOutcomes` (`shared/edge-health/shadow.ts`, D-951), unchanged (R1). The weekly pass (D-888) writes the same
 * rows when it runs; whichever comes first writes, the other finds the signal done (`ON CONFLICT DO NOTHING` besides).
 *
 * On the account the live guard watches — the login MetaTrader is on, whose broker's bars these are — off in the
 * simulator and with no clock offset; at most one look an hour; never while the weekly pass is reading MetaTrader's
 * history (one M1 history read at a time). Silent: no alert, no toast, nothing near the executor (`shadow-only.test.ts`).
 *
 * Each look, in the weekly run's window (`outcomesDue` — the owner's ruling R4: never in his session):
 * 1. **pending** — the account's signals of broker days before today with no outcome row, within the weekly read's reach
 *    (`MAX_CHUNKS` weeks); never one the rule can never walk (`unwalkable`: no instrument, another scale, below the
 *    minimum lot — known from the records, said by the day's list), never one this process already tried today;
 * 2. **read** — per symbol, the closed M1 bars from the earliest pending day to today's start (`readDays`); any answer
 *    refused is no read, tried again next hour;
 * 3. **judged** — only days the bars prove over (`provenDays`: a bar at the day's end minute, or a later day's bar);
 * 4. **written** — `shadowRowsOf` over the bars, each day whole or not at all, every row `safeParse`d, in one transaction
 *    with no `await` between the computation and the write. A second look writes nothing; nothing pending, it reads nothing.
 *
 * **What the rule withheld is said, never guessed**: NO_BAR (the read held the day but not the signal's minute),
 * UNFINISHED (a walk the bars end inside), DAY_INCOMPLETE (a sibling of either). Held in this process's memory, by
 * signal, and tried again once a broker day; after a restart such a signal is "not judged" until the next look.
 */
export interface OutcomeDaysPassDeps {
  readonly db: Db
  readonly bars: OhlcBarsSource
  readonly sim: boolean
  readonly report?: (cause: unknown) => void
  /** Another pass is reading MetaTrader's M1 history now (the weekly run): this look waits for the next tick. */
  readonly otherReading?: () => boolean
}

/** What a look met for a signal the rule withheld — `shadowOutcomes`' own words, or a day its bars did not prove over. */
export type WithheldWhy = Exclude<WithheldReason, 'NO_SIZE'> | 'NOT_OVER'

export interface OutcomeDaysPass {
  tick(now: Date, watched: Watched | null): void
  look(now: Date, watched: Watched | null): Promise<void>
  changedAt(): string | null
  /** True only while a look awaits MetaTrader's history. */
  reading(): boolean
  /** This process's last word on each withheld signal of the account — empty after a restart, never a guess. */
  withheldOf(accountId: string): ReadonlyMap<string, WithheldWhy>
}

const HOUR_SECONDS = 3600

export function createOutcomeDaysPass(deps: OutcomeDaysPassDeps): OutcomeDaysPass {
  const lastHour = new Map<string, number>()
  /** signal id → the broker day it was last tried on, and what the rule said then. */
  const tried = new Map<string, { readonly day: string; readonly why: WithheldWhy; readonly accountId: string }>()
  let changed: string | null = null
  let busy = false
  let reading = false

  async function look(now: Date, watched: Watched | null): Promise<void> {
    if (deps.sim || watched === null) return
    const account = getAccount(deps.db, watched.accountId)
    if (account === null || account.archived_at !== null) return
    const offset = clockBasis(listOffsetsFor(deps.db, account.id, watched.login), null)?.storedFrom?.offset_minutes
    if (offset === undefined) return
    const brokerNow = brokerNowUnix(now, offset)
    if (!outcomesDue(brokerNow) || deps.otherReading?.() === true) return
    const hour = Math.floor(brokerNow / HOUR_SECONDS)
    if (lastHour.get(account.id) === hour) return
    lastHour.set(account.id, hour)

    const todayStart = brokerDayStart(brokerNow)
    const today = brokerDayOfUnix(todayStart)
    const reach = brokerDayOfUnix(todayStart - MAX_CHUNKS * CHUNK_DAYS * DAY_SECONDS)
    const unjudged = listSignalsWithoutOutcome(deps.db, account.id, reach, today)
    for (const symbol of [...new Set(unjudged.map((signal) => signal.symbol))]) {
      const instrument = getInstrument(deps.db, account.id, symbol)
      if (instrument === null) continue
      const pending = unjudged.filter((signal) => signal.symbol === symbol && unwalkable(signal, instrument) === null && tried.get(signal.id)?.day !== today)
      const earliest = pending[0]?.broker_day
      if (earliest === undefined) continue
      reading = true
      const read = await readDays(deps.bars, symbol, instrument.price_scale, earliest, todayStart).finally(() => { reading = false })
      if (!read.ok) continue
      // From here to the write nothing is awaited: the `done` set shadowRowsOf reads and the rows it returns are one moment.
      const proven = provenDays(read.bars)
      const at = nowIsoWithOffset(now)
      const shadow = shadowRowsOf({ db: deps.db, accountId: account.id, symbol, instrument, bars: read.bars, from: earliest, to: brokerDayOfUnix(todayStart - DAY_SECONDS), at })
      const dayOf = new Map(unjudged.map((signal) => [signal.id, signal.broker_day]))
      const kept = shadow.days.filter((day) => proven.has(dayOf.get(day[0]?.signal_id ?? '') ?? '')).filter((day) => whole(day))
      const written = deps.db.transaction((): number => kept.flat().filter((row) => addShadowOutcome(deps.db, row)).length)()
      if (written > 0) changed = at
      remember(account.id, today, pending, kept.flat(), shadow.withheld, proven)
    }
  }

  /** A day's rows are kept whole or not at all: its later day rules were judged with its earlier rows (D-951, m2). */
  function whole(day: readonly SignalShadowOutcome[]): boolean {
    const refused = day.find((row) => !SignalShadowOutcomeSchema.safeParse(row).success)
    if (refused !== undefined) (deps.report ?? console.error)(new Error(`[edge-health] a shadow outcome was refused; its day is not kept: ${refused.signal_id}`))
    return refused === undefined
  }

  /** What each pending signal met today: written (forgotten), withheld by the rule, or on a day the bars did not prove over. */
  function remember(accountId: string, today: string, pending: readonly Signal[], kept: readonly SignalShadowOutcome[], withheld: readonly { readonly signal_id: string; readonly reason: WithheldReason }[], proven: ReadonlySet<string>): void {
    const keptIds = new Set(kept.map((row) => row.signal_id))
    const reasons = new Map(withheld.map((one) => [one.signal_id, one.reason]))
    for (const signal of pending) {
      const reason = reasons.get(signal.id)
      if (keptIds.has(signal.id)) tried.delete(signal.id)
      else if (!proven.has(signal.broker_day)) tried.set(signal.id, { day: today, why: 'NOT_OVER', accountId })
      // A day the schema refused (said above) is withheld whole, as the rule withholds a day it cannot finish.
      else tried.set(signal.id, { day: today, why: reason === undefined || reason === 'NO_SIZE' ? 'DAY_INCOMPLETE' : reason, accountId })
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
    reading: () => reading,
    withheldOf: (accountId) => new Map([...tried].filter(([, one]) => one.accountId === accountId).map(([id, one]) => [id, one.why])),
  }
}
