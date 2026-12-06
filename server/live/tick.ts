import { brokerStampIso } from '../../shared/broker-clock.ts'
import { brokerDayOfUnix, brokerDayStart, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { Fired, GuardFacts } from '../../shared/live-guard/facts.ts'
import { positionIdOf, rowOf } from '../../shared/live-guard/pyramid-view.ts'
import { stopsGivenHeartbeat } from '../../shared/live-guard/recorder-present.ts'
import { splitDay } from '../../shared/live-guard/split-day.ts'
import type { ReaderState } from '../../shared/live-guard/notify/plan-pushes.ts'
import type { DayGate, GuardStatus } from '../../shared/live-guard/status.ts'
import { frozenState } from '../../shared/survive/tomorrow.ts'
import type { AlertEvent } from '../../shared/schemas/alert-event.ts'
import { sideOfDeal } from '../../shared/schemas/deal.ts'
import { localDay, nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { createExcursionLook } from '../http/excursion-pass.ts'
import { accountBoundTo } from '../repository/accounts.ts'
import { listAlertsOfBrokerDay, recordAlert } from '../repository/alert-events.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { listDayContexts } from '../repository/day-contexts.ts'
import { listDayMoods } from '../repository/day-moods.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listKnownLegs, recordLeg, seeLockDay } from '../repository/pyramid-facts.ts'
import { listScenarioPositions } from '../repository/scenario-groups.ts'
import { NO_BARS, type BarsSource } from '../terminal/bars-source.ts'
import type { TerminalSource } from '../terminal/connector.ts'
import type { LiveSource } from '../terminal/live-source.ts'
import type { StopFileSource } from '../terminal/stop-files.ts'
import type { Deliver } from './deliver.ts'
import type { EndsMark, JudgedDay } from './judged-day.ts'
import { cacheKey, createDealsCache } from './deals-cache.ts'
import { createLevelMoveLook } from './level-moves.ts'
import { createReadAsks } from './read-asks.ts'
import { createRecording } from './recording.ts'
import { watchingStatusOf } from './status-of.ts'
import type { NewsPass } from './news.ts'
import type { PricePass } from './prices.ts'
import type { InstrumentAuto } from '../terminal/instrument-auto.ts'
import type { ShotPass } from './shots.ts'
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
 * - **What was stored this tick is handed to `deliver`** — the toast and the phone push (5L-A-2). Only an alert whose
 *   row is new is handed on, so nothing is delivered twice either.
 * - **A pyramid's legs and a locked day's P/L are written down as they are seen** (`pyramid_legs`, `profit_lock_days`,
 *   5L-B2): the room a leg was sized in and the peak of a locked day cannot be rebuilt afterwards.
 * - **The broker day's deals become `#trade` and `#result` cards** (`recording.ts`, 5L-B; spec §1.5 and §3 L-B) —
 *   through the day sync's own proposal and plan, unless the account's switch is off.
 * - **The recorder's SL/TP lines are kept** (`level-moves.ts`, STOP-HIST-1); its chart pictures go onto their cards
 *   (`shots.ts`, 5L-C), a picture it could not take is R21; its calendar is R22/R23, his price alerts R24 (5L-D).
 *
 * The guard warns and never acts on MetaTrader: this file's effect is rows in `alert_events` and those two tables, a
 * clock measurement, and — since 5L-B — the cards of his own trades. Time and ids are injected.
 */
export interface GuardDeps {
  readonly db: Db
  readonly live: LiveSource
  readonly terminal: Pick<TerminalSource, 'readHistory'>
  /** The M1 bars a closed trade's excursion is read from (EXIT-PRICE part 2); absent, nothing is read. */
  readonly bars?: BarsSource
  /** The recorder's event files: R16's evidence, and the SL/TP moves the cards show (STOP-HIST-1). */
  readonly stops: Pick<StopFileSource, 'readRecorderFiles'>
  readonly now: () => Date
  readonly newId: () => string
  /** Where the alerts of a tick go beyond the day view, and what it answers of the recorder (`deliver.ts`, 5L-A-2). */
  readonly deliver: Deliver
  /** The daily backup's hook, for the cards the guard writes by itself (`recording.ts`, 5L-B). */
  readonly afterWrite?: () => void
  /** The recorder's chart pictures, taken onto their cards each tick (5L-C, D-547); absent, none are looked for. */
  readonly shots?: ShotPass
  /** The recorder's calendar (R22/R23) and his price alerts against the quote (R24), 5L-D; absent, neither is looked at. */
  readonly news?: NewsPass
  readonly prices?: PricePass
  readonly instruments?: InstrumentAuto // TERM-1: confirms the account's instruments from the deals read (`deals-cache.ts`, D-831)
  readonly onJudged?: (judged: JudgedDay) => void // each judging, handed on whole: EXEC-1's send gates and E-6 (D-709)
  readonly endsOf: (accountId: string) => EndsMark | null // the executor's ended orders: the deals read again after each (DEALS-1); never left out
  readonly dayGateOf: (accountId: string, now: Date) => DayGate | null // E-6's reading of the day, lent by the executor (D-1147); never left out
  readonly report?: (cause: unknown) => void
}

export interface Guard {
  tick(): Promise<void>
  status(): GuardStatus
  ask(accountId: string): number | null // «خواندن دوباره» (D-1147): a whole read at the next tick, its count; null unless watching it
}

export function createGuard(deps: GuardDeps): Guard {
  let status: GuardStatus = { state: 'starting' }
  let reader: ReaderState = 'never'
  const stopMoves = createStopMoves(deps.stops)
  const excursions = createExcursionLook({ db: deps.db, bars: deps.bars ?? NO_BARS, ...(deps.report === undefined ? {} : { report: deps.report }) })
  const recording = createRecording({
    db: deps.db, newId: deps.newId, ...(deps.afterWrite === undefined ? {} : { afterWrite: deps.afterWrite }), ...(deps.report === undefined ? {} : { report: deps.report }),
  })
  const keepMoves = createLevelMoveLook({
    db: deps.db, newId: deps.newId, ...(deps.afterWrite === undefined ? {} : { afterWrite: deps.afterWrite }), ...(deps.report === undefined ? {} : { report: deps.report }),
  })

  const asks = createReadAsks() // his «خواندن دوباره», counted (GUARD-READ-1): in memory, from 0 at every start
  const dealsFor = createDealsCache({ ...deps, asks })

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
    const { read, atMs: dealsAtMs, ends: dealsEnds, seq } = await dealsFor(account, snapshot, now)

    // The broker's clock, by the measurements kept for this login — the read above has just added its own.
    const basis = clockBasis(listOffsetsFor(deps.db, account.id, login), null)
    if (basis === null || basis.storedFrom === null) return (status = { state: 'clock' }, false)
    const brokerOffsetMinutes = basis.storedFrom.offset_minutes
    const brokerNow = brokerNowUnix(now, brokerOffsetMinutes)
    const dayStartUnix = brokerDayStart(brokerNow)
    const broker_day = brokerDayOfUnix(brokerNow)

    const split = read === null ? null : splitDay(read, dayStartUnix, new Set(snapshot.positions.map((position) => position.ticket)))
    const settings = getGuardSettings(deps.db, account.id)
    // No event file yet, but a fresh heartbeat — as the last tick read it — is a recorder that is there (D-493).
    const stops = stopsGivenHeartbeat(await stopMoves.read({ snapshot, deals: read, dayStartUnix, now }), reader)
    // 5L-B: the day's deals become cards before the day is judged, so R17 asks about a card that is already there.
    const files = stopMoves.files()
    const unrecorded = read === null || settings.auto_record !== 1 || account.archived_at !== null ? [] : recording.look({
      account, snapshot: read, brokerDay: broker_day, recorder: files.entries, now,
      signature: [cacheKey(snapshot), ...snapshot.positions.map((position) => String(position.stop_scaled)), String(files.atMs), String(seq)].join('|'), // the read's number: a forced read's deals become cards (B4)
    })
    // STOP-HIST-1: every SL/TP line of today's and the open positions, kept once per read of the files.
    if (files.entries !== null) {
      keepMoves.look({
        accountId: account.id, login, entries: files.entries, readAtMs: files.atMs, dayStartUnix, at: nowIsoWithOffset(now),
        openTickets: new Set(snapshot.positions.map((position) => position.ticket)),
      })
    }
    const facts: GuardFacts = {
      brokerNowUnix: brokerNow,
      dayStartUnix,
      brokerOffsetMinutes,
      localOffsetMinutes: -now.getTimezoneOffset(),
      account: { balance_minor: snapshot.account.balance_minor, equity_minor: snapshot.account.equity_minor },
      initialBalanceMinor: account.initial_balance_minor, // R31's static base: his account's own setting (D-675)
      positions: snapshot.positions,
      today: split?.today ?? null,
      history: split?.history ?? null,
      instruments: new Map(listInstruments(deps.db, account.id).map((instrument) => [instrument.symbol, instrument])), // the watched account's own (0027)
      limits: { daily_loss_max_bp: account.daily_loss_max_bp, risk_pct_max_bp: account.risk_pct_max_bp },
      settings,
      stops,
      legs: listKnownLegs(deps.db, account.id, broker_day, snapshot.positions.map((position) => positionIdOf(position))),
      trades: read === null || split === null ? new Map() : recording.reasons(account, read, split.today.deals.filter((deal) => sideOfDeal(deal.entry) === 'closing')),
      scenarios: listScenarioPositions(deps.db, account.id), // tickets only: which positions two either/or plans lead to (R20)
      contexts: listDayContexts(deps.db, account.id, broker_day), // his calls of the day, judged by fill time (R25, R26)
      moods: listDayMoods(deps.db, account.id, broker_day), // his moods of the day, judged by his end_moods (R29)
    }

    const fired: Fired[] = listAlertsOfBrokerDay(deps.db, account.id, broker_day).map((alert) => ({
      rule: alert.rule, subject: alert.subject, step: alert.step, broker_time_unix: Date.parse(`${alert.broker_time}Z`) / 1000, measured: alert.measured,
    }))
    const evaluation = evaluate(facts, fired)
    const missed = deps.shots?.look({ account, login, fired }) ?? [] // 5L-C: pictures onto their cards; R21 for the missing
    const at = nowIsoWithOffset(now)
    const news = deps.news?.look({ account, login, brokerNow, fired }) ?? []
    const prices = await deps.prices?.look({ account, login, brokerDay: broker_day, brokerOffsetMinutes, now, at })
    const broker_time = brokerStampIso(brokerNow)
    const stored: AlertEvent[] = []
    const summary = read === null ? null : recording.summary(account, read, dayStartUnix, now)
    // One transaction: a leg is sized once, and R11 judges it on that one tick — its row and its alert are stored
    // together, so a process that dies between the two leaves neither a leg that was never judged nor an alert twice.
    deps.db.transaction(() => {
      if (summary !== null) recordAlert(deps.db, summary) // R18: the day that ended, under its own day — level 1, handed to nobody
      const priced = prices?.commit(at) ?? [] // an alert's «فعال شد» beside its R24 row, and the day's alerts expired
      for (const alert of [...evaluation.alerts, ...unrecorded, ...missed, ...news, ...priced]) {
        const event = { id: deps.newId(), account_id: account.id, ...alert, broker_day, broker_time, day: localDay(now), occurred_at: at }
        if (recordAlert(deps.db, event)) stored.push(event)
      }
      for (const leg of evaluation.pyramids?.fresh ?? []) {
        recordLeg(deps.db, { account_id: account.id, broker_day, ...rowOf(leg), broker_time, occurred_at: at, survive_state: frozenState(evaluation.survive) })
      }
      // H-PYR-1b: on a day the lock holds, how far the day's P/L went after it — a reading that exists nowhere later.
      const lock = [...fired, ...evaluation.alerts].find((alert) => alert.rule === 'R13')
      const trigger = lock?.measured?.day_pnl_minor
      if (typeof trigger === 'number' && evaluation.figures !== null) {
        seeLockDay(deps.db, { account_id: account.id, broker_day, trigger_day_pnl_minor: trigger, day_pnl_minor: evaluation.figures.day_pnl_minor, broker_time })
      }
    })()
    handOn({ watched: { account, login }, fired: stored, now })
    deps.onJudged?.({ accountId: account.id, facts, evaluation, deals: read?.deals ?? [], dealsAtMs, dealsEnds, ordersRead: read === null ? null : { login: read.account.number, orders: read.orders, refused: read.orders_refused.length, connected: read.connected ?? null }, atMs: now.getTime() })

    status = watchingStatusOf({
      account, login, at, brokerDay: broker_day, facts, evaluation, fired, settings, deals: read?.deals ?? [],
      recordedAt: recording.recordedAt(), movesAt: keepMoves.movesAt(), writes: recording.writes() + keepMoves.writes(), reader,
      news: deps.news, prices: deps.prices, asks: asks.of(account.id), dayGate: dayGateNow(account.id, now),
    })
    // Last, after the alerts are stored and handed on, so a slow bars read never delays the judging: a position
    // closed today takes how far it went, read once per change of MetaTrader's state (EXIT-PRICE part 2, D-477).
    if (read !== null && split !== null && settings.auto_record === 1 && account.archived_at === null) {
      await excursions(`${account.id}|${cacheKey(snapshot)}|${String(seq)}`, { account, login, deals: read.deals, closings: split.today.deals, now })
    }
    return true
  }

  /** E-6's reading, lent (D-1147): one that throws is reported and said as not known — the status still stands, as before. */
  function dayGateNow(accountId: string, now: Date): DayGate | null | undefined {
    try {
      return deps.dayGateOf(accountId, now)
    } catch (cause: unknown) {
      ;(deps.report ?? console.error)(cause)
      return undefined
    }
  }

  return { tick, status: () => status, ask: (accountId) => (status.state === 'watching' && status.account_id === accountId ? asks.ask(accountId) : null) }
}
