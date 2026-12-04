import { brokerStampIso } from '../../shared/broker-clock.ts'
import { brokerNowUnix } from '../../shared/broker-day.ts'
import { formatScaled } from '../../shared/price.ts'
import { monthHash } from '../../shared/routes-hash.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import { localDateTime } from '../../shared/time.ts'
import type { Db } from '../db/connection.ts'
import { headerCallDay } from '../http/account-broker-day.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { getAccount } from '../repository/accounts.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { pauseInForceAt } from '../repository/day-pauses.ts'
import { getVoices } from '../repository/guard-settings.ts'
import { noticeVerdict, type NoticeVerdict } from './notice-rule.ts'
import { SIGNAL_NOTICE_WORDS, type SignalNoticeWords } from './notice-words.ts'

/**
 * **A new shadow signal on the desktop** (DESK-NOTIFY-1 part A, D-1136; the owner's note #N-86QQX item 15, his rulings of
 * 2026-11-23 15:23 and 2026-11-24 06:55; PAUSE-1's drop) — the one exception to D-856's "written and never alerted": the
 * journal's own window, through the one desktop door, handed in by the composition root and never imported (so this folder
 * still reaches no alert row, Telegram, phone, Windows toast or order — `shadow-only.test.ts`). It announces; it never makes a
 * plan and never sends: its one press opens the journal on the signal's day, whose side column holds the box, newest first.
 *
 * **Once per signal, keyed by `(account, symbol, minute)`** — the table's own key, not the row's id (a restore inside the window
 * would make the same signal a new row). Handed only the rows the pass's transaction INSERTED (after it returned — a rolled-back
 * write throws out of `detect` first); each is decided at most once — before the door is called — said, or dropped by
 * `noticeVerdict`; a held one is judged again on each loop tick until it is decided. A restart forgets a held one (said); its
 * catch-up rows are past their window and dropped. Nothing is written for a notice: the signal stays `SHADOW`. Outside the tips:
 * no impression, no cap, no rotation. A read that throws is reported and the signal dropped — never said on a guess.
 */
export interface SignalNoticeDoor {
  say(request: { readonly lines: readonly string[]; readonly quiet: string; readonly mark: 'none'; readonly stay: 'timed'; readonly open?: string }): void
  /** The tips' own hold (S5): a journal dialog open, or within a minute of the open-position count changing. */
  calmHeld(accountId: string, nowMs: number): boolean
}

/** What the rule reads of the journal, at each decision — nothing is cached: a press of his switch is obeyed at once. */
export interface SignalNoticeReads {
  readonly switchOn: (accountId: string) => boolean
  readonly paused: (accountId: string, now: Date) => boolean
  readonly dayEnded: (accountId: string, now: Date) => boolean
}

export interface SignalNoticeDeps extends SignalNoticeReads {
  readonly door: SignalNoticeDoor
  /** The guard's last judging of the account, as the executor keeps it (`judgedOf`) — the rule reads its age. */
  readonly judgedOf: (accountId: string) => JudgedDay | null
  readonly language: () => 'fa' | 'en'
  /** This journal's origin: the press opens the signal's day here and nowhere else. */
  readonly origin: string
  readonly report?: (cause: unknown) => void
}

export interface SignalNotice {
  /** The rows the pass's transaction inserted, after it returned. */
  kept(signals: readonly Signal[], now: Date): void
  /** Each loop tick: the held ones judged again — no timer of its own. */
  tick(now: Date): void
}

/** The journal's reads: his switch (`signal_notice`, 0084), a pause in force (0088), his «پایان روز» for the account's day now. */
export function signalNoticeReads(db: Db): SignalNoticeReads {
  return {
    switchOn: (accountId) => getVoices(db, accountId).signal_notice === 1,
    paused: (accountId, now) => pauseInForceAt(db, accountId, now.toISOString()) !== null,
    dayEnded: (accountId, now) => {
      const account = getAccount(db, accountId)
      const today = account === null ? null : headerCallDay(db, account, now)
      return today !== null && getDayEnd(db, accountId, today) !== null
    },
  }
}

/** The window's lines (§150 rows 13–15): his minute, the symbol and side, «سایه»; the marks on their own line; the press's day. */
export function signalNoticeOf(signal: Signal, words: SignalNoticeWords, origin: string): { readonly lines: readonly string[]; readonly quiet: string; readonly open: string } {
  const price = (scaled: number): string => formatScaled(scaled, signal.price_scale)
  const instant = new Date((signal.signal_time - signal.broker_offset_minutes * 60) * 1000).toISOString()
  return {
    lines: [
      words.line(localDateTime(instant).slice(11, 16), signal.symbol, words.side[signal.side]),
      words.prices(price(signal.e1_scaled), price(signal.sl_scaled), price(signal.tp_scaled)),
    ],
    quiet: words.quiet(brokerStampIso(signal.signal_time).slice(11, 16)),
    open: `${origin.replace(/\/+$/u, '')}/${monthHash(signal.account_id, signal.broker_day.slice(0, 7), signal.broker_day)}`,
  }
}

const keyOf = (signal: Signal): string => `${signal.account_id}|${signal.symbol}|${String(signal.signal_time)}`

export function createSignalNotice(deps: SignalNoticeDeps): SignalNotice {
  const report = deps.report ?? console.error
  const decided = new Set<string>()
  const pending = new Map<string, Signal>()

  const verdictOf = (signal: Signal, now: Date): NoticeVerdict => {
    try {
      return noticeVerdict(signal, {
        brokerNow: brokerNowUnix(now, signal.broker_offset_minutes), nowMs: now.getTime(),
        switchOn: deps.switchOn(signal.account_id), paused: deps.paused(signal.account_id, now), dayEnded: deps.dayEnded(signal.account_id, now),
        judged: deps.judgedOf(signal.account_id), calmHeld: deps.door.calmHeld(signal.account_id, now.getTime()),
      })
    } catch (cause: unknown) {
      report(cause)
      return { verdict: 'drop', why: 'off' }
    }
  }

  const judge = (now: Date): void => {
    for (const [key, signal] of pending) {
      const verdict = verdictOf(signal, now)
      if (verdict.verdict === 'wait') continue
      // Decided before the door is called: at most once, never twice.
      pending.delete(key)
      decided.add(key)
      if (verdict.verdict !== 'say') continue
      try {
        deps.door.say({ ...signalNoticeOf(signal, SIGNAL_NOTICE_WORDS[deps.language()], deps.origin), mark: 'none', stay: 'timed' })
      } catch (cause: unknown) {
        report(cause)
      }
    }
  }

  return {
    kept(signals, now) {
      for (const signal of signals) {
        const key = keyOf(signal)
        if (!decided.has(key) && !pending.has(key)) pending.set(key, signal)
      }
      judge(now)
    },
    tick: judge,
  }
}
