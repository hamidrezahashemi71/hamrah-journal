import { brokerDayOfUnix, brokerDayStart, brokerNowUnix } from '../../shared/broker-day.ts'
import { clockBasis } from '../../shared/clock-history.ts'
import { isMarketClosedDay } from '../../shared/market-closed.ts'
import type { GuardStatus } from '../../shared/live-guard/status.ts'
import { SignalSchema, type Signal, type SignalReading } from '../../shared/schemas/signal.ts'
import { m5FromM1, M1_SECONDS, settledOnly } from '../../shared/sp2l/bars.ts'
import { contextDueAt, contextReadWindow, proposalOfBars } from '../../shared/sp2l/context-proposal.ts'
import { detectSp2l } from '../../shared/sp2l/detect.ts'
import { DETECT_FROM_MINUTE, DETECT_TO_MINUTE } from '../../shared/sp2l/detect-window.ts'
import { SP2L_RULES } from '../../shared/sp2l/params.ts'
import { nowIsoWithOffset } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import type { CalendarSource } from '../live/calendar-source.ts'
import { getAccount } from '../repository/accounts.ts'
import { listOffsetsFor } from '../repository/broker-clock-offsets.ts'
import { addContextProposal, getContextProposal } from '../repository/context-proposals.ts'
import { listDayContexts } from '../repository/day-contexts.ts'
import { noteDetectorMinute, noteRead } from '../repository/day-watch.ts'
import { getInstrument } from '../repository/instruments.ts'
import { daySymbolFor } from '../repository/latest-symbol.ts'
import { addSignal } from '../repository/signals.ts'
import type { OhlcBarsSource } from '../terminal/bars-source.ts'
import type { SignalNotice } from './notice.ts'
import { readWindow, type WindowRead } from './read.ts'
import { signalRows } from './rows.ts'

/**
 * **SIG-A's shadow pass** (D-856) — run by the server's one loop beside the other passes (the loop is the only timer,
 * D-386), on the account the live guard watches: the one MetaTrader is logged in to, whose broker's bars these are.
 *
 * Once per broker minute it may do two things — and, since WATCH-1 (D-955), write down that it was watching — and writes
 * nothing else anywhere:
 * - **From 09:30 broker, the day's context proposal** — once per day; a connector that does not answer is tried again
 *   the next minute, and fewer than 60 M5 bars are waited for until 10:30 before the day is stored «نامعلوم».
 * - **From 10:32 to 15:13, the detector** — the signal bars 10:30 … 15:10 of the brief; 10:32 is when the first one's key
 *   bar has closed, and 15:13 gives the last one's key a minute to spare (scope-warden's cut from 15:30). Each minute it
 *   reads the day's bars from 09:00 and keeps every hit not kept yet — so a minute missed (the connector busy, the
 *   journal restarted) is caught up, and the same hit met again writes nothing.
 *
 * **A bar is used only once a later bar follows it** (`settledOnly`, R4 — `data-integrity-reviewer`'s SEVERE, D-859):
 * every window is read through the minute now forming and its last bar is never used, and the proposal waits for a bar
 * after 09:29. The host's clock, a quarter-hour offset with up to a minute of residual, never decides it — a row is kept
 * for good, so a bar read before its last tick would be wrong for good.
 *
 * **One symbol a day** (D-859): chosen at 09:30 by the morning's rule (the latest #trade/#plan's symbol) and kept — the
 * day's proposal's, else the one first chosen from 09:30 — so a #plan on another symbol at 11:00 does not move the
 * series SIG-C reconciles, and one written at 08:00 still counts.
 *
 * **WATCH-1: the day's `day_watch` row.** Each minute of 09:30–15:13 of a market day that it looks — MetaTrader answering
 * the guard, the day's symbol found — is a read (`noteRead`); each detector read that came back with the day's bars is a
 * detector minute (`noteDetectorMinute`). Each write is its own try: a failure is reported once and never stops the
 * proposal or the detector — the shadow series matters more than the note that it was watched.
 *
 * **SHADOW.** No alert, no `alert_events` row (a level-2 or 3 row there would reach Telegram), no toast, no weight, no
 * gate, nothing near the executor (D-388, D-696) — `shadow-only.test.ts` holds what this folder may reach. Off in
 * the simulator: a replayed day is not today's market (SIM-4 imports the detector itself). **One exception, his
 * (DESK-NOTIFY-1, D-1136):** the rows a minute's transaction inserted are handed, after it returned, to `notice` — the
 * journal's own desktop window, handed in by the composition root, by his switch only (`notice.ts`).
 */
/** Ninety bars before the first signal bar: its 10-bar mean range and 14-bar ATR read ROWS before it, gaps or none. */
export const LOOKBACK_FROM_MINUTE = 9 * 60

const minuteOf = (brokerTime: number): number => brokerTime - (brokerTime % M1_SECONDS)

export interface SignalPassDeps {
  readonly db: Db
  readonly bars: OhlcBarsSource
  readonly calendar: CalendarSource
  readonly newId: () => string
  readonly sim: boolean
  readonly report?: (cause: unknown) => void
  /** A new signal on the desktop (DESK-NOTIFY-1 part A, D-1136): handed the rows inserted, after the write; none in a test that mounts none. */
  readonly notice?: SignalNotice | undefined
}

/** The account the guard watches, and the login MetaTrader is on — null when it watches none. */
export interface Watched {
  readonly accountId: string
  readonly login: number
}

export const watchedOf = (status: GuardStatus): Watched | null => (status.state === 'watching' ? { accountId: status.account_id, login: status.login } : null)

export interface SignalPass {
  /** The loop's call: one look at a time, never awaited by the loop. */
  tick(now: Date, watched: Watched | null): void
  /** One look, awaited — what `tick` runs. */
  look(now: Date, watched: Watched | null): Promise<void>
  /** When this run last kept a signal or a proposal: the day view re-reads when it moves (S4). Null until it has. */
  changedAt(): string | null
  /** What the last read for the account met. */
  reading(accountId: string): SignalReading
}

interface Look {
  readonly accountId: string
  readonly login: number
  readonly symbol: string
  readonly priceScale: number
  readonly offset: number
  readonly brokerNow: number
  readonly dayStart: number
  readonly at: string
  readonly now: Date
  /** Not Saturday or Sunday — a day the market prints, so a look is worth writing down (WATCH-1). */
  readonly marketDay: boolean
}

export function createSignalPass(deps: SignalPassDeps): SignalPass {
  const lastMinute = new Map<string, number>()
  const readings = new Map<string, SignalReading>()
  /** `account|broker day` → the symbol the day's look first chose, when no proposal names one yet. */
  const pinned = new Map<string, string>()
  const refused = new Set<string>()
  const unwatched = new Set<string>()
  let changed: string | null = null
  let busy = false

  const read = async (look: Look, from: number, to: number): Promise<WindowRead> => {
    const answer = await readWindow(deps.bars, look.symbol, look.priceScale, from, to)
    readings.set(look.accountId, answer.ok ? 'OK' : answer.reading)
    return answer
  }

  async function propose(look: Look): Promise<void> {
    const day = brokerDayOfUnix(look.dayStart)
    if (look.brokerNow < contextDueAt(look.dayStart) || getContextProposal(deps.db, look.accountId, day) !== null) return
    const { from, to } = contextReadWindow(look.dayStart)
    const answer = await read(look, from, minuteOf(look.brokerNow))
    if (!answer.ok) return
    // 09:29's bar is final only once the market has printed after it — and a day with no market says nothing.
    if (!answer.bars.some((bar) => bar.time > to)) return
    const proposal = proposalOfBars(m5FromM1(answer.bars.filter((bar) => bar.time <= to), contextDueAt(look.dayStart)))
    if (proposal.state === 'unknown' && look.brokerNow < look.dayStart + SP2L_RULES.windowFromMinute * M1_SECONDS) return
    const figures = proposal.state === 'unknown'
      ? { label: 'UNKNOWN' as const, ratio_bp: null, move_atr_hundredths: null }
      : { label: proposal.label, ratio_bp: proposal.ratio_bp, move_atr_hundredths: proposal.move_atr_hundredths }
    const row = { id: deps.newId(), account_id: look.accountId, broker_day: day, symbol: look.symbol, ...figures, m5_bars: proposal.m5_bars, computed_at: look.at }
    if (addContextProposal(deps.db, row)) changed = look.at
  }

  async function detect(look: Look): Promise<void> {
    const minuteOfDay = Math.floor((look.brokerNow - look.dayStart) / M1_SECONDS)
    if (minuteOfDay < DETECT_FROM_MINUTE || minuteOfDay > DETECT_TO_MINUTE) return
    const answer = await read(look, look.dayStart + LOOKBACK_FROM_MINUTE * M1_SECONDS, minuteOf(look.brokerNow))
    if (!answer.ok) return
    if (look.marketDay && answer.bars.length > 0) noteWatch('detector', look, () => { noteDetectorMinute(deps.db, { account_id: look.accountId, time: minuteOf(look.brokerNow) }) })
    const rows = signalRows(detectSp2l(settledOnly(answer.bars), look.brokerNow), {
      accountId: look.accountId, symbol: look.symbol, priceScale: look.priceScale, offsetMinutes: look.offset,
      // Every call of the day, an adopted re-check included (UX-11 item 31, D-1053): a signal is stamped once, at its minute.
      calls: listDayContexts(deps.db, look.accountId, brokerDayOfUnix(look.dayStart)), calendar: deps.calendar.of(look.login), detectedAt: look.at, newId: deps.newId,
    })
    const kept: Signal[] = []
    deps.db.transaction(() => {
      for (const row of rows) {
        // A row the schema refuses (levels collapsed onto E1 by rounding, say) is said once and skipped — never a
        // rollback that would cost every later hit of the day, minute after minute.
        const checked = SignalSchema.safeParse(row)
        if (!checked.success) refusedOnce(`${row.account_id}|${row.symbol}|${String(row.signal_time)}`, checked.error)
        else if (addSignal(deps.db, checked.data)) kept.push(checked.data)
      }
    })()
    if (kept.length === 0) return
    changed = look.at
    // After the write returned, never inside it: a rolled-back write has thrown out of `detect` and announces nothing (D-1136).
    try {
      deps.notice?.kept(kept, look.now)
    } catch (cause: unknown) {
      (deps.report ?? console.error)(cause)
    }
  }

  /** A watch fact not written is said once per account, day and writer — and the pass goes on (WATCH-1). */
  function noteWatch(writer: 'read' | 'detector', look: Look, write: () => void): void {
    try {
      write()
    } catch (cause: unknown) {
      const key = `${look.accountId}|${brokerDayOfUnix(look.dayStart)}|${writer}`
      if (unwatched.has(key)) return
      unwatched.add(key)
      ;(deps.report ?? console.error)(new Error(`[signals] the day's watch fact was not written: ${key}`, { cause }))
    }
  }

  function refusedOnce(key: string, cause: unknown): void {
    if (refused.has(key)) return
    refused.add(key)
    ;(deps.report ?? console.error)(new Error(`[signals] a hit was refused and not kept: ${key}`, { cause }))
  }

  async function look(now: Date, watched: Watched | null): Promise<void> {
    if (deps.sim || watched === null) return
    const account = getAccount(deps.db, watched.accountId)
    if (account === null || account.archived_at !== null) return
    const offset = clockBasis(listOffsetsFor(deps.db, account.id, watched.login), null)?.storedFrom?.offset_minutes
    if (offset === undefined) return
    const brokerNow = brokerNowUnix(now, offset)
    const minute = Math.floor(brokerNow / M1_SECONDS)
    if (lastMinute.get(account.id) === minute) return
    lastMinute.set(account.id, minute)
    const dayStart = brokerDayStart(brokerNow)
    // Nothing is read, and no symbol chosen, before 09:30: the day's symbol is the latest card's AT 09:30, not at midnight.
    if (brokerNow < contextDueAt(dayStart)) return
    const day = `${account.id}|${brokerDayOfUnix(dayStart)}`
    const symbol = getContextProposal(deps.db, account.id, brokerDayOfUnix(dayStart))?.symbol ?? pinned.get(day) ?? daySymbolFor(deps.db, account)
    const instrument = symbol === null ? null : getInstrument(deps.db, account.id, symbol)
    if (symbol === null || instrument === null) return
    pinned.set(day, symbol)
    const at: Look = {
      accountId: account.id, login: watched.login, symbol, priceScale: instrument.price_scale, offset, brokerNow, dayStart, at: nowIsoWithOffset(now), now,
      marketDay: !isMarketClosedDay(brokerDayOfUnix(dayStart)),
    }
    if (at.marketDay && brokerNow - dayStart < (DETECT_TO_MINUTE + 1) * M1_SECONDS) noteWatch('read', at, () => { noteRead(deps.db, { account_id: account.id, time: minuteOf(brokerNow) }) })
    await propose(at)
    await detect(at)
  }

  return {
    tick(now, watched) {
      // The held notices are judged again on every loop tick, whatever the look is doing — no timer of its own (D-1136).
      try {
        deps.notice?.tick(now)
      } catch (cause: unknown) {
        (deps.report ?? console.error)(cause)
      }
      if (busy) return
      busy = true
      void look(now, watched)
        .catch((cause: unknown) => { (deps.report ?? console.error)(cause) })
        .finally(() => { busy = false })
    },
    look,
    changedAt: () => changed,
    reading: (accountId) => readings.get(accountId) ?? 'IDLE',
  }
}
