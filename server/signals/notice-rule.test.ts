import { describe, expect, it } from 'vitest'

import { windowOf } from '../../shared/edge-health/actions.ts'
import { JUDGED_FRESH_MS } from '../../shared/executor/send-gates.ts'
import { evaluate } from '../../shared/live-guard/evaluate.ts'
import type { GuardFacts } from '../../shared/live-guard/facts.ts'
import { DAY_START, deal, facts } from '../../shared/live-guard/test-facts.ts'
import type { JudgedDay } from '../live/judged-day.ts'
import { noticeVerdict, type NoticeFacts } from './notice-rule.ts'

/**
 * **Said, held or dropped** (DESK-NOTIFY-1 part A, D-1136) — every state his rulings name, on the guard's own fixture account
 * (10,000.00, a 2 % daily limit). Every time is BROKER seconds: the signal bar at 12:00 broker, its key bar closing at 12:02,
 * its E1 window ending at 12:08.
 */
const ACCOUNT = 'acct-1'
const SIGNAL_TIME = DAY_START + 12 * 3600
const SIGNAL = { signal_time: SIGNAL_TIME, account_id: ACCOUNT }
const NOW_MS = 1_800_000_000_000
const SEEN = SIGNAL_TIME + 2 * 60 + 5

const judgedOf = (guard: GuardFacts = facts(), age = 1_000, accountId = ACCOUNT): JudgedDay =>
  ({ accountId, facts: guard, evaluation: evaluate(guard, []), deals: [], dealsAtMs: null, atMs: NOW_MS - age })

const at = (over: Partial<NoticeFacts> = {}): NoticeFacts =>
  ({ brokerNow: SEEN, nowMs: NOW_MS, switchOn: true, paused: false, dayEnded: false, judged: judgedOf(), calmHeld: false, ...over })

/** A signal whose key bar closes at `hour:minute` broker (its own bar two minutes before). */
const keyClosingAt = (hour: number, minute: number) => ({ signal_time: DAY_START + hour * 3600 + minute * 60 - 120, account_id: ACCOUNT })

describe('his switch', () => {
  it('on, a fresh judging of an open day, nothing held → said', () => {
    expect(noticeVerdict(SIGNAL, at())).toEqual({ verdict: 'say' })
  })
  it('off → dropped, whatever else holds', () => {
    expect(noticeVerdict(SIGNAL, at({ switchOn: false }))).toEqual({ verdict: 'drop', why: 'off' })
    expect(noticeVerdict(SIGNAL, at({ switchOn: false, judged: null }))).toEqual({ verdict: 'drop', why: 'off' })
  })
})

describe('the engine’s hours and the signal’s window, in broker seconds', () => {
  it('a key bar closing at 10:32 or 15:13 is said; 10:31 and 15:14 are dropped', () => {
    for (const [hour, minute] of [[10, 32], [15, 13]] as const) {
      const signal = keyClosingAt(hour, minute)
      expect(noticeVerdict(signal, at({ brokerNow: signal.signal_time + 125 }))).toEqual({ verdict: 'say' })
    }
    for (const [hour, minute] of [[10, 31], [15, 14]] as const) {
      const signal = keyClosingAt(hour, minute)
      expect(noticeVerdict(signal, at({ brokerNow: signal.signal_time + 125 }))).toEqual({ verdict: 'drop', why: 'hours' })
    }
  })
  it('said up to the window’s last second, dropped from its end on (a catch-up, or one held too long)', () => {
    const end = windowOf(SIGNAL).window_to
    expect(end).toBe(SIGNAL_TIME + 480)
    expect(noticeVerdict(SIGNAL, at({ brokerNow: end - 1 }))).toEqual({ verdict: 'say' })
    expect(noticeVerdict(SIGNAL, at({ brokerNow: end }))).toEqual({ verdict: 'drop', why: 'past-window' })
    expect(noticeVerdict(SIGNAL, at({ brokerNow: end, judged: null }))).toEqual({ verdict: 'drop', why: 'past-window' })
  })
})

describe('a paused day (PAUSE-1) — dropped, never held', () => {
  it('dropped with a fresh judging, and with none at all', () => {
    expect(noticeVerdict(SIGNAL, at({ paused: true }))).toEqual({ verdict: 'drop', why: 'paused' })
    expect(noticeVerdict(SIGNAL, at({ paused: true, judged: null }))).toEqual({ verdict: 'drop', why: 'paused' })
    expect(noticeVerdict(SIGNAL, at({ paused: true, calmHeld: true }))).toEqual({ verdict: 'drop', why: 'paused' })
  })
})

describe('a stopped day — E-6’s reading exactly', () => {
  it('his «پایان روز» drops it, however old the judging', () => {
    expect(noticeVerdict(SIGNAL, at({ dayEnded: true }))).toEqual({ verdict: 'drop', why: 'stopped' })
    expect(noticeVerdict(SIGNAL, at({ dayEnded: true, judged: judgedOf(facts(), JUDGED_FRESH_MS + 60_000) }))).toEqual({ verdict: 'drop', why: 'stopped' })
    expect(noticeVerdict(SIGNAL, at({ dayEnded: true, judged: null }))).toEqual({ verdict: 'drop', why: 'stopped' })
  })
  it('a fresh judging with R1 reached, R6 at its most, or an end mood drops it', () => {
    const stopped = [
      facts({ deals: [deal({ entry: 'OUT', profit_minor: -20_000 })] }),
      facts({ settings: { max_trades_per_day: 1 }, deals: [deal({ entry: 'IN' })] }),
      facts({ moods: [{ mood: 'ANGRY', at: '2026-10-12T08:00:00.000Z' }] }),
    ]
    for (const guard of stopped) expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(guard) }))).toEqual({ verdict: 'drop', why: 'stopped' })
  })
  it('a loss short of the limit is no stop', () => {
    expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(facts({ deals: [deal({ entry: 'OUT', profit_minor: -19_999 })] })) }))).toEqual({ verdict: 'say' })
  })
})

describe('the journal cannot tell whether the day is stopped (his Q2 = A) — held', () => {
  it('no judging, another account’s, or one older than JUDGED_FRESH_MS → held; at exactly its age → said', () => {
    expect(noticeVerdict(SIGNAL, at({ judged: null }))).toEqual({ verdict: 'wait', why: 'unread' })
    expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(facts(), 1_000, 'acct-2') }))).toEqual({ verdict: 'wait', why: 'unread' })
    expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(facts(), JUDGED_FRESH_MS + 1) }))).toEqual({ verdict: 'wait', why: 'unread' })
    expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(facts(), JUDGED_FRESH_MS) }))).toEqual({ verdict: 'say' })
  })
  it('a fresh judging whose deals were not read, with R1 on → held; with R1 and R6 off → said', () => {
    expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(facts({ today: 'unread' })) }))).toEqual({ verdict: 'wait', why: 'unread' })
    const r6Only = facts({ today: 'unread', limits: { daily_loss_max_bp: null }, settings: { max_trades_per_day: 3 } })
    expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(r6Only) }))).toEqual({ verdict: 'wait', why: 'unread' })
    const neither = facts({ today: 'unread', limits: { daily_loss_max_bp: null }, settings: { max_trades_per_day: null } })
    expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(neither) }))).toEqual({ verdict: 'say' })
  })
  it('an end mood is the journal’s own: it drops even when the deals were not read', () => {
    const angry = facts({ today: 'unread', moods: [{ mood: 'ANGRY', at: '2026-10-12T08:00:00.000Z' }] })
    expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(angry) }))).toEqual({ verdict: 'drop', why: 'stopped' })
  })
})

describe('the calm hold, and a position open', () => {
  it('a journal dialog open or the position count just changed → held', () => {
    expect(noticeVerdict(SIGNAL, at({ calmHeld: true }))).toEqual({ verdict: 'wait', why: 'calm' })
  })
  it('a position open is no reason by itself: the signal is still said', () => {
    const holding = facts({ positions: [{ ticket: 'POSITION:386000001', symbol: 'XAUUSD', direction: 'LONG', volume_lots_hundredths: 5, price_scale: 100, entry_scaled: 415_000, stop_scaled: 414_000, target_scaled: null, profit_minor: -500, swap_minor: 0, opened_broker_time_unix: SIGNAL_TIME - 600 }], floating_minor: -500 })
    expect(noticeVerdict(SIGNAL, at({ judged: judgedOf(holding) }))).toEqual({ verdict: 'say' })
  })
})
