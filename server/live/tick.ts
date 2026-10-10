import { brokerStampIso } from '../../shared/broker-clock.ts'
import { brokerDayOfUnix, brokerDayStart, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { Fired, GuardFacts } from '../../shared/live-guard/facts.ts'
import { splitDay } from '../../shared/live-guard/split-day.ts'
import type { ReaderState } from '../../shared/live-guard/notify/plan-pushes.ts'
import { budgetStatusOf, type GuardStatus } from '../../shared/live-guard/status.ts'
import type { Account } from '../../shared/schemas/account.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import type { DealsSnapshot } from '../../shared/schemas/deal.ts'
import type { LiveSnapshot } from '../../shared/schemas/live.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { historyWindowFor } from '../http/terminal-deals.ts'
import { recordMeasuredClock } from '../http/record-clock.ts'
import { accountBoundTo } from '../repository/accounts.ts'
import { listAlertsOfBrokerDay, recordAlert } from '../repository/alert-events.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listInstruments } from '../repository/instruments.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { LiveSource } from '../terminal/live-source.ts'
import type { StopFileSource } from '../terminal/stop-files.ts'
import type { Deliver } from './deliver.ts'
import { createStopMoves } from './stop-moves.ts'

/**
 * **One look at MetaTrader by the live guard: read, judge, store** (5L-A). The loop calls `tick`; nothing else does.
 *
 * - **`GET /live` every tick** — the balance, the equity and the open positions. Cheap, and all R3 needs.
 * - **The account's deals only when something happened** — at the first tick, and whenever the balance or the set of
 *   open positions differs from the last read's. That read waits ~1.5 s inside the connector (it measures the broker's
 *   clock), so it is never made on a quiet tick. It is split at the broker's midnight on every tick, which is how a
 *   new broker day begins without a read.
 * - **A read that failed is retried no sooner than a minute later**, and the rules that needed it say "unavailable".
 * - **The deals must answer for the very balance the snapshot holds.** The read takes a second and a half, and a
 *   position that closes inside it is in the deals and not in the snapshot: judged together they would count that
 *   close twice — once realized, once still floating — and store a wrong alert for good. Such a read is set aside
 *   and the next tick, whose snapshot has caught up, reads again (`data-integrity-reviewer`, SEVERE, fixed).
 * - **Every alert is stored through its unique key**, so a tick that repeats — a reconnect, a restart — writes nothing.
 * - **The recorder's event files only when a stop changed** (`stop-moves.ts`, 5L-B1) — R16's evidence. An account with
 *   no recorder is judged from the connector alone: the budget, the profit lock and R14 need nothing else.
 *
 * - **What was stored this tick is handed to `deliver`** — the toast and the phone push (5L-A-2). Only an alert whose
 *   row is new is handed on, so nothing is delivered twice either.
 *
 * The guard warns and never acts: this file's whole effect is rows in `alert_events` and a clock measurement. Time and
 * ids are injected.
 */
export interface GuardDeps {
  readonly db: Db
  readonly live: LiveSource
  readonly terminal: Pick<TerminalSource, 'readHistory'>
  /** The recorder's event files, for R16 alone. */
  readonly stops: Pick<StopFileSource, 'readRecorderFiles'>
  readonly now: () => Date
  readonly newId: () => string
  /** Where the alerts of a tick go beyond the day view, and what it answers of the recorder (`deliver.ts`, 5L-A-2). */
  readonly deliver: Deliver
  readonly report?: (cause: unknown) => void
}

export interface Guard {
  tick(): Promise<void>
  status(): GuardStatus
}

/** How long a failed deals read is left alone before it is tried again. */
export const RETRY_FAILED_READ_MS = 60_000

interface DealsCache {
  readonly key: string
  /** Null when the read did not come back as deals. */
  readonly read: Pick<DealsSnapshot, 'deals' | 'balance_deals' | 'opening_orders'> | null
  readonly atMs: number
}

/** What a deals read answers for: this login, at this balance, holding these positions. */
const cacheKey = (snapshot: LiveSnapshot): string =>
  [snapshot.account.number, snapshot.account.balance_minor, ...snapshot.positions.map((position) => `${position.ticket}/${String(position.volume_lots_hundredths)}`)].join('|')

export function createGuard(deps: GuardDeps): Guard {
  let status: GuardStatus = { state: 'starting' }
  let cache: DealsCache | null = null
  let reader: ReaderState = 'never'
  const stopMoves = createStopMoves(deps.stops)

  async function dealsFor(account: Account, snapshot: LiveSnapshot, now: Date): Promise<DealsCache['read']> {
    const key = cacheKey(snapshot)
    const fresh = cache !== null && cache.key === key && (cache.read !== null || now.getTime() - cache.atMs < RETRY_FAILED_READ_MS)
    if (cache !== null && fresh) return cache.read

    const window = historyWindowFor(account.opened_on, now)
    const reading = await deps.terminal.readHistory(window.from, window.to)
    // The deals must be this login's: a terminal switched between the two reads answers for another account.
    const usable = reading.state === 'present' && reading.snapshot.account.number === snapshot.account.number
    if (usable) recordMeasuredClock(deps.db, account, reading.snapshot, now)
    // Newer than the snapshot: nothing is judged from the pair, and nothing is cached, so the next tick reads again.
    if (usable && reading.snapshot.account.balance_minor !== snapshot.account.balance_minor) return null
    cache = { key, read: usable ? reading.snapshot : null, atMs: now.getTime() }
    return cache.read
  }

  /** Delivery never stops the judging: a queue file that could not be read this tick is reported, and read the next. */
  function handOn(input: Parameters<Deliver>[0]): void {
    try {
      reader = deps.deliver(input)
    } catch (cause: unknown) {
      ;(deps.report ?? console.error)(cause)
    }
  }

  /** One look. Whatever it finds — no terminal included — the pushes still open are settled (`deliver.ts`). */
  async function tick(): Promise<void> {
    const delivered = await judge()
    if (!delivered) handOn({ watched: null, fired: [], now: deps.now() })
  }

  /** True when it reached the delivery itself. */
  async function judge(): Promise<boolean> {
    const reading = await deps.live.readLive()
    if (reading.state === 'absent') return (status = { state: 'absent', reason: reading.reason }, false)
    if (reading.state === 'unreadable') return (status = { state: 'unreadable' }, false)

    const { snapshot } = reading
    const login = snapshot.account.number
    const account = accountBoundTo(deps.db, login)
    if (account === null) return (status = { state: 'unbound', login }, false)

    const now = deps.now()
    const read = await dealsFor(account, snapshot, now)

    // The broker's clock, by the measurements kept for this login — the read above has just added its own.
    const basis = clockBasis(listOffsetsFor(deps.db, account.id, login), null)
    if (basis === null || basis.storedFrom === null) return (status = { state: 'clock' }, false)
    const brokerOffsetMinutes = basis.storedFrom.offset_minutes
    const brokerNow = brokerNowUnix(now, brokerOffsetMinutes)
    const dayStartUnix = brokerDayStart(brokerNow)
    const broker_day = brokerDayOfUnix(brokerNow)

    const split = read === null ? null : splitDay(read, dayStartUnix, new Set(snapshot.positions.map((position) => position.ticket)))
    const facts: GuardFacts = {
      brokerNowUnix: brokerNow,
      dayStartUnix,
      brokerOffsetMinutes,
      localOffsetMinutes: -now.getTimezoneOffset(),
      account: { balance_minor: snapshot.account.balance_minor, equity_minor: snapshot.account.equity_minor },
      positions: snapshot.positions,
      today: split?.today ?? null,
      history: split?.history ?? null,
      instruments: new Map(listInstruments(deps.db).map((instrument) => [instrument.symbol, instrument])),
      limits: { daily_loss_max_bp: account.daily_loss_max_bp, risk_pct_max_bp: account.risk_pct_max_bp },
      settings: getGuardSettings(deps.db, account.id),
      stops: await stopMoves.read({ snapshot, deals: read, dayStartUnix, now }),
    }

    const fired: Fired[] = listAlertsOfBrokerDay(deps.db, account.id, broker_day).map((alert) => ({
      rule: alert.rule, subject: alert.subject, step: alert.step, broker_time_unix: Date.parse(`${alert.broker_time}Z`) / 1000, measured: alert.measured,
    }))
    const evaluation = evaluate(facts, fired)
    const at = nowIsoWithOffset(now)
    const stored: AlertEvent[] = []
    for (const alert of evaluation.alerts) {
      const event = { id: deps.newId(), account_id: account.id, ...alert, broker_day, broker_time: brokerStampIso(brokerNow), day: localDay(now), occurred_at: at }
      if (recordAlert(deps.db, event)) stored.push(event)
    }
    handOn({ watched: { account, login }, fired: stored, now })

    status = {
      state: 'watching', account_id: account.id, login, at, broker_day,
      unavailable: evaluation.unavailable, unpriced: evaluation.unpriced, no_recorder: evaluation.noRecorder,
      budget: budgetStatusOf(evaluation.budget, [...fired, ...evaluation.alerts].some((alert) => alert.rule === 'R13')),
      day_pnl_minor: evaluation.figures?.day_pnl_minor ?? null,
      balance_at_day_start_minor: evaluation.figures?.balance_at_day_start_minor ?? null,
      reader,
    }
    return true
  }

  return { tick, status: () => status }
}
