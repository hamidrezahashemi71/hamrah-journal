import { brokerDayStart } from '../../shared/broker-day.ts'
import { windowOf } from '../../shared/edge-health/actions.ts'
import { dailyLimitReached, redDayGate, tradesToday } from '../../shared/executor/day-gates.ts'
import { JUDGED_FRESH_MS } from '../../shared/executor/send-gates.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import { M1_SECONDS } from '../../shared/sp2l/bars.ts'
import { DETECT_FROM_MINUTE, DETECT_TO_MINUTE } from '../../shared/sp2l/detect-window.ts'
import type { JudgedDay } from '../live/judged-day.ts'

/**
 * **Whether a new shadow signal is said on the desktop now, held, or dropped** (DESK-NOTIFY-1 part A, D-1136; his rulings of
 * 2026-11-23 15:23 and 2026-11-24 06:55 Q2 = A; PAUSE-1's "signals are not announced while paused", 2026-11-25 15:42). Pure;
 * every time is BROKER seconds (`brokerNow` at the signal's own offset — never the host's epoch), as the window and the
 * detector's minutes are. In this order:
 *
 * 1. **His switch off** → dropped (and decided: turning it on never says it late).
 * 2. **Its key bar's close outside the engine's hours** (10:32–15:13 broker, the detector's own) → dropped.
 * 3. **Past its E1 window** (`windowOf`: 8 minutes after its bar opened) → dropped — a catch-up or a held one too late.
 * 4. **The day paused** (PAUSE-1) → DROPPED, never held: a pause is the journal's own fact, known without MetaTrader.
 * 5. **The day stopped** — E-6's reading exactly (`executor/pass.ts`'s `dayReasonOf`): his «پایان روز» whatever the judging's
 *    age, else a FRESH judging's `redDayGate` (R1's limit, R6 at its most, R29's mood gate) → dropped.
 * 6. **The journal cannot tell whether the day is stopped** → HELD (his Q2 = A), re-judged each tick: said once a fresh judging
 *    says the day is open, dropped if it says stopped or the window passes. Cannot tell: no judging fresher than
 *    `JUDGED_FRESH_MS`, or a fresh one whose day was not read while R1 or R6 is on (`dailyLimitReached` / `tradesToday` unknown —
 *    E-6 reads "not red" there, which removes nothing; for an invitation to trade, the same unknown holds it).
 * 7. **The calm hold** (the tips' own: a journal dialog open, or a minute after the open-position count changed) → held.
 *    A position open is no reason by itself: the signal is still said, in this calm form (his ruling).
 * 8. Otherwise → said.
 */
export type NoticeVerdict =
  | { readonly verdict: 'say' }
  | { readonly verdict: 'wait'; readonly why: 'unread' | 'calm' }
  | { readonly verdict: 'drop'; readonly why: 'off' | 'hours' | 'past-window' | 'paused' | 'stopped' }

export interface NoticeFacts {
  /** Broker unix seconds now, at the signal's own offset. */
  readonly brokerNow: number
  readonly nowMs: number
  readonly switchOn: boolean
  readonly paused: boolean
  /** His «پایان روز» for the account's day now. */
  readonly dayEnded: boolean
  /** The guard's last judging of the signal's account — fresh or not; the rule reads its age. */
  readonly judged: JudgedDay | null
  readonly calmHeld: boolean
}

/** The minute of the broker day the signal's key bar closed — the detector's first chance to keep it. */
const keyCloseMinute = (signal: Pick<Signal, 'signal_time'>): number =>
  (signal.signal_time + 2 * M1_SECONDS - brokerDayStart(signal.signal_time)) / M1_SECONDS

export function noticeVerdict(signal: Pick<Signal, 'signal_time' | 'account_id'>, facts: NoticeFacts): NoticeVerdict {
  if (!facts.switchOn) return { verdict: 'drop', why: 'off' }
  const minute = keyCloseMinute(signal)
  if (minute < DETECT_FROM_MINUTE || minute > DETECT_TO_MINUTE) return { verdict: 'drop', why: 'hours' }
  if (facts.brokerNow >= windowOf(signal).window_to) return { verdict: 'drop', why: 'past-window' }
  if (facts.paused) return { verdict: 'drop', why: 'paused' }
  if (facts.dayEnded) return { verdict: 'drop', why: 'stopped' }
  const judged = facts.judged
  const fresh = judged !== null && judged.accountId === signal.account_id && facts.nowMs - judged.atMs <= JUDGED_FRESH_MS
  if (!fresh) return { verdict: 'wait', why: 'unread' }
  if (redDayGate(judged, false, []) !== null) return { verdict: 'drop', why: 'stopped' }
  const trades = tradesToday(judged)
  if (dailyLimitReached(judged) === null || (trades !== null && trades.n === null)) return { verdict: 'wait', why: 'unread' }
  if (facts.calmHeld) return { verdict: 'wait', why: 'calm' }
  return { verdict: 'say' }
}
