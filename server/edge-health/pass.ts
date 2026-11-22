import { brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { SIGNAL1_PYRAMID } from '../../shared/edge-health/params.ts'
import { runEdge } from '../../shared/edge-health/run.ts'
import { edgeRunDue, weekRowEnds, weekStartOf } from '../../shared/edge-health/window.ts'
import { EdgeHealthSchema, SignalReconciliationSchema, SignalShadowOutcomeSchema, type EdgeHealth } from '../../shared/schemas/edge-health.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { latestProposalSymbol } from '../repository/context-proposals.ts'
import { addEdgeHealth, edgeHealthEndsWithin } from '../repository/edge-health.ts'
import { getInstrument } from '../repository/instruments.ts'
import { addReconciliation } from '../repository/signal-reconciliations.ts'
import { addShadowOutcome } from '../repository/signal-shadow-outcomes.ts'
import type { Watched } from '../signals/pass.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import { readHistory } from './read.ts'
import { reconciliationsOf } from './reconcile.ts'
import { shadowRowsOf } from './shadow-rows.ts'

/**
 * **SIG-C's weekly pass** (D-888) — one more on the server's one loop (D-386: the loop is the only timer), on the account
 * the live guard watches: the login MetaTrader is on, whose broker's bars these are. Off in the simulator (a replayed
 * week is not the market's) and with no guard.
 *
 * Once a week, and silently — no alert, no `alert_events` row, no toast, no Telegram, nothing near the executor
 * (`shadow-only.test.ts` walks its imports): from broker Saturday 01:00, or, the weekend missed, a weekday before 09:30
 * (the owner's ruling R4) — never in his session. At most one attempt an hour per account, held in memory: a restart
 * may try once more, harmlessly, since a written week writes nothing. Each attempt:
 *
 * 1. the account's SP2L series — its newest 09:30 proposal's symbol — and that instrument; none, nothing;
 * 2. nothing more once a run of the week is written (one ending in the seven days before its Saturday);
 * 3. the window's bars from MetaTrader (`readHistory`) — any answer refused, or a history short of 61 days: nothing;
 * 4. the declared candidate over them (`runEdge`, untuned — R1), the window's taken signals (`reconciliationsOf`) and
 *    every shadow signal's own walk not yet kept (`shadowRowsOf`, SIG-C-SHADOW, D-951), written in one transaction: a
 *    week is whole or absent.
 *
 * The row lands on a weekend or before 09:30, and the day view reads it at its next load (scope-warden's cut of a live
 * stamp, D-888).
 */
export interface EdgeHealthPassDeps {
  readonly db: Db
  readonly bars: OhlcBarsSource
  readonly newId: () => string
  readonly sim: boolean
  readonly report?: (cause: unknown) => void
  /** Another pass is reading MetaTrader's M1 history now — this look waits for the next tick (SIG-HIST-1, D-1073). */
  readonly otherReading?: () => boolean
}

export interface EdgeHealthPass {
  /** The loop's call: one look at a time, never awaited by the loop. */
  tick(now: Date, watched: Watched | null): void
  /** One look, awaited — what `tick` runs. */
  look(now: Date, watched: Watched | null): Promise<void>
  changedAt(): string | null
  /** True only while a look awaits MetaTrader's history: one M1 history read at a time with the daily pass (D-1073). */
  reading(): boolean
}

const HOUR_SECONDS = 3600

export function createEdgeHealthPass(deps: EdgeHealthPassDeps): EdgeHealthPass {
  const lastHour = new Map<string, number>()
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
    if (!edgeRunDue(brokerNow) || deps.otherReading?.() === true) return
    const hour = Math.floor(brokerNow / HOUR_SECONDS)
    if (lastHour.get(account.id) === hour) return
    lastHour.set(account.id, hour)

    const symbol = latestProposalSymbol(deps.db, account.id)
    const instrument = symbol === null ? null : getInstrument(deps.db, account.id, symbol)
    if (symbol === null || instrument === null) return
    const weekStart = weekStartOf(brokerNow)
    const ends = weekRowEnds(weekStart)
    if (edgeHealthEndsWithin(deps.db, account.id, symbol, ends.from, ends.to)) return

    reading = true
    const history = await readHistory(deps.bars, symbol, instrument.price_scale, weekStart).finally(() => { reading = false })
    if (!history.ok) return
    const at = nowIsoWithOffset(now)
    const run = runEdge({ bars: history.bars, instrument })
    const edge: EdgeHealth = EdgeHealthSchema.parse({
      id: deps.newId(), account_id: account.id, symbol, period_from: history.window.from, period_to: history.window.to,
      days: run.days, trend_days: run.trend_days, trades: run.trades.length, sum_r_hundredths: run.sum_r_hundredths,
      net_minor: run.net_minor, start_balance_minor: SIGNAL1_PYRAMID.startBalanceMinor, max_dd_bp: run.max_dd_bp,
      max_dd_minor: run.max_dd_minor, by_hour: run.by_hour, price_scale: instrument.price_scale, computed_at: at,
    })
    // A row the schema refuses is said and skipped — never a rollback that would cost the week its run, hour after hour
    // (data-integrity-reviewer, D-891); its signal is tried again next week.
    const reconciliations = reconciliationsOf({
      db: deps.db, accountId: account.id, symbol, instrument, bars: history.bars, from: history.window.from, to: history.window.to, at,
    }).flatMap((row) => {
      const checked = SignalReconciliationSchema.safeParse(row)
      if (!checked.success) (deps.report ?? console.error)(new Error(`[edge-health] a reconciliation was refused and not kept: ${row.signal_id}`, { cause: checked.error }))
      return checked.success ? [checked.data] : []
    })
    // A day's rows are kept whole or not at all: its later day rules were judged with its earlier rows (D-951, reviewer m2).
    const shadow = shadowRowsOf({ db: deps.db, accountId: account.id, symbol, instrument, bars: history.bars, from: history.window.from, to: history.window.to, at })
    if (shadow.misScaled > 0) (deps.report ?? console.error)(new Error(`[edge-health] ${String(shadow.misScaled)} signal(s) at another price scale than ${symbol}'s were not walked`))
    const shadows = shadow.days.flatMap((day) => {
      const refused = day.map((row) => ({ row, checked: SignalShadowOutcomeSchema.safeParse(row) })).find(({ checked }) => !checked.success)
      if (refused !== undefined) (deps.report ?? console.error)(new Error(`[edge-health] a shadow outcome was refused; its day is not kept: ${refused.row.signal_id}`, { cause: refused.checked.error }))
      return refused === undefined ? day : []
    })
    const added = deps.db.transaction((): boolean => {
      const written = addEdgeHealth(deps.db, edge)
      for (const row of reconciliations) addReconciliation(deps.db, row)
      for (const row of shadows) addShadowOutcome(deps.db, row)
      return written
    })()
    if (added) changed = at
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
  }
}
