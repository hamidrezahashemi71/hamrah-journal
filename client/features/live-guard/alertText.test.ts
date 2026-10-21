import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import type { AlertEvent, Measured } from '../../../shared/schemas/alert-event.ts'
import type { AlertPush } from '../../../shared/schemas/alert-push.ts'
import { wordsFor } from '../../app/locale/words.ts'
import { alertNotes, alertText, clockOfMinute, pushNote, telegramNote } from './alertText.ts'
import { LIVE_GUARD_WORDS } from './locale/index.ts'

/**
 * **An alert's stored figures become its sentence** (5L-A). The figures are the ones the engine's own tests fire
 * (`shared/live-guard/*.test.ts`), so the sentence is checked against what really reaches the table.
 */
const words = wordsFor(LIVE_GUARD_WORDS, 'en')

const alert = (rule: string, measured: Measured, step = 0): AlertEvent => ({
  id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20', account_id: '7c1e2d3f-4a5b-4c6d-8e7f-9a0b1c2d3e4f', rule, level: 2, subject: '', step,
  broker_day: '2026-10-12', broker_time: '2026-10-12T12:00:00', day: '2026-10-12', occurred_at: '2026-10-12T12:30:00+03:30', measured,
})
const said = (rule: string, measured: Measured, step = 0) => alertText(alert(rule, measured, step), words, 'USD')

describe('alertText', () => {
  it('says each rule with the figures it was measured from', () => {
    expect(said('R1', { day_pnl_minor: -10_050, limit_minor: 20_100 }, 50)).toBe('Daily loss at 50% of your limit: 100.50 USD of 201.00 USD.')
    expect(said('R2', { symbol: 'XAUUSD', volume_lots_hundredths: 10 })).toBe('XAUUSD 0.10 lot was opened after the daily limit was reached.')
    expect(said('R3', { symbol: 'XAUUSD', seconds_without_stop: 120 })).toBe('XAUUSD has had no stop for 2 min.')
    expect(said('R4', { symbol: 'XAUUSD', direction: 'LONG', risk_minor: 19_050, limit_minor: 10_000 })).toBe(
      'Risk open on XAUUSD long is 190.50 USD — over your 100.00 USD per trade.',
    )
    expect(said('R5', { symbol: 'XAUUSD', seconds_after_loss: 899, loss_minor: -4_035, window_minutes: 15 })).toBe(
      'XAUUSD was opened 14 min 59 s after a loss of 40.35 USD — inside your 15 min window.',
    )
    // D-662: the Nth trade ends the day; one past it is over the day's most.
    expect(said('R6', { trades: 2, max_trades_per_day: 2 })).toBe('Trade 2 of 2 — the day is over.')
    expect(said('R6', { trades: 4, max_trades_per_day: 3 })).toBe('Trade 4 of 3 — over the day’s maximum.')
    expect(said('R29', { mood: 'GREEDY', mood_at: '2026-10-21T07:42:00.000Z' })).toBe('Mood Greedy logged — per rule Q1 the day is over.')
    expect(said('R7', { symbol: 'XAUUSD', local_minute: 530, allowed_from_minute: 540, allowed_to_minute: 1_260 })).toBe(
      'XAUUSD was opened at 08:50, outside your hours 09:00–21:00.',
    )
    expect(said('R8', { drawdown_minor: 30_900, peak_balance_minor: 1_030_000 })).toBe(
      'Equity is 309.00 USD below the account’s closed-balance peak of 10,300.00 USD. Per-trade risk is halved.',
    )
  })

  /** A look that itself failed is stored with no symbol and no position: its own sentence, never one with two `?` in it. */
  it('says a deal that was not recorded with its position, and a look that failed without one (5L-B-fix)', () => {
    expect(said('R19', { symbol: 'XAUUSD', position: 900_000_001, reason: 'fee-charged', ticket: 'DEAL:800000003' })).toBe(
      'XAUUSD 900000001 was not recorded automatically — open “Sync this day” to see why.',
    )
    expect(said('R19', { reason: 'recording-failed' })).toBe('Automatic recording did not run — open “Sync this day”.')
    expect(alertText(alert('R19', { reason: 'recording-failed' }), wordsFor(LIVE_GUARD_WORDS, 'fa'), 'USD')).toBe('ثبت خودکار انجام نشد — «همگام‌سازی این روز» را باز کنید.')
  })

  /** Session 6 (§48): one list form, naming only what is missing — and a row stored before it reads as the reason. */
  it('says what a closed trade still lacks, in one list', () => {
    const at = { symbol: 'XAUUSD', local_minute: 690 }
    expect(said('R17', { ...at, missing: 'reason+setup+adherence' })).toBe('XAUUSD 11:30 — still to do: reason, setup, plan answer.')
    expect(said('R17', { ...at, missing: 'setup' })).toBe('XAUUSD 11:30 — still to do: setup.')
    expect(said('R17', at)).toBe('XAUUSD 11:30 — still to do: reason.')
    expect(renderToStaticMarkup(alertText(alert('R17', { ...at, missing: 'reason+adherence' }), wordsFor(LIVE_GUARD_WORDS, 'fa'), 'USD'))).toBe(
      'معاملهٔ <bdi dir="ltr">XAUUSD</bdi> ساعت <bdi dir="ltr">11:30</bdi> — هنوز مانده: دلیل، طبق پلن؟.',
    )
  })

  it('says the budget’s rules (5L-B1) with theirs', () => {
    expect(said('R9', { used_minor: 200_001, budget_minor: 200_000 })).toBe('Risk used today is 2,000.01 USD — over your daily risk budget of 2,000.00 USD.')
    expect(said('R13', { day_pnl_minor: 200_000, lock_level_minor: 100_000 })).toBe(
      'Profit lock: the day is up 2,000.00 USD. No new entries — move your stops to keep at least 1,000.00 USD today.',
    )
    expect(said('R13a', { secured_minor: 90_000, lock_level_minor: 100_000 })).toBe('Profit lock: your stops do not keep 1,000.00 USD yet.')
    expect(said('R13b', { symbol: 'XAUUSD', volume_lots_hundredths: 10 })).toBe('XAUUSD 0.10 lot was opened after the profit lock.')
    expect(said('R14', { open_positions: 2, seconds_left: 900 })).toBe('Open positions: 2 — the broker’s day ends in 15 min.')
    expect(said('R15', { budget_minor: 200_000 })).toBe('Today: daily risk budget 2,000.00 USD.')
    expect(said('R16', { symbol: 'XAUUSD', price_scale: 100, from_scaled: 414_000, to_scaled: 413_500 })).toBe(
      'XAUUSD: the stop was moved away from price, 4140.00 to 4135.00.',
    )
    expect(said('R16', { symbol: 'XAUUSD', from_scaled: 414_000, to_scaled: 413_500 })).toBe('XAUUSD: the stop was moved away from price, ? to ?.')
  })

  it('says a short as a short', () => {
    expect(said('R4', { symbol: 'US30', direction: 'SHORT', risk_minor: 12_000, limit_minor: 10_000 })).toContain('US30 short')
  })

  /** The figures `pyramid-rules.test.ts` fires (5L-B2). */
  it('says the pyramid’s three rules with the leg, the risk and the count each measured', () => {
    expect(said('R10', { symbol: 'XAUUSD', volume_lots_hundredths: 62, leg_index: 2, legs_at_risk: 1 })).toBe('XAUUSD: leg 2 was added while an earlier leg is not at break-even.')
    expect(said('R11', { symbol: 'XAUUSD', leg_index: 2, risk_minor: 51_200, allowed_risk_minor: 50_000, step_risk_minor: 800 })).toBe(
      'XAUUSD: leg 2 risks 512.00 USD — over the 500.00 USD the formula allows.',
    )
    // D-421: the risk R11 judged is the distance with what closing the leg will cost — 940.00 + 65.80.
    expect(said('R11', { symbol: 'XAUUSD', leg_index: 1, risk_minor: 94_000, exit_cost_minor: 6_580, allowed_risk_minor: 100_000 })).toBe(
      'XAUUSD: leg 1 risks 1,005.80 USD — over the 1,000.00 USD the formula allows.',
    )
    expect(said('R12', { symbol: 'XAUUSD', volume_lots_hundredths: 100, adds: 3, max_adds: 2 })).toBe('XAUUSD: add 3 — your maximum is 2.')
    expect(said('R11', { symbol: 'XAUUSD' })).toBe('XAUUSD: leg ? risks ? — over the ? the formula allows.')
  })

  /** 5L-C: the two ways a chart picture is missing — no chart of that timeframe open, or MetaTrader's own error. */
  it('says R21 for a picture with no chart to take it from, and for one MetaTrader refused', () => {
    expect(said('R21', { symbol: 'XAUUSD', frame: 'M5', side: 'entry', reason: 'no-chart', error: 0, deal: 387_001_234 })).toBe(
      'No M5 picture of XAUUSD at the entry: no M5 chart of it was open in MetaTrader.',
    )
    expect(said('R21', { symbol: 'XAUUSD', frame: 'M1', side: 'exit', reason: 'failed', error: 4001, deal: 387_001_299 })).toBe(
      'No M1 picture of XAUUSD at the exit: MetaTrader error 4001.',
    )
  })

  /**
   * 5L-D: a release at 15:30 on the broker's clock is 16:00 on his — the alert's own two stamps, 12:00 broker and
   * 12:30 his, say so — and its window closes fifteen minutes after it.
   */
  it('says R22 and R23 at his own time first, with the broker’s beside it', () => {
    const at_broker_unix = Date.UTC(2026, 9, 12, 15, 30) / 1000
    expect(said('R22', { currency: 'USD', event: 'Nonfarm Payrolls', at_broker_unix }, 15)).toBe('USD Nonfarm Payrolls in 15 min — at 16:00 your time (15:30 broker time).')
    expect(said('R23', { currency: 'USD', event: 'Nonfarm Payrolls', at_broker_unix })).toBe('News window: USD Nonfarm Payrolls at 16:00 — until 16:15.')
  })

  it('says R24 with the side that reached the level, the level, and his note', () => {
    const measured = { symbol: 'XAUUSD', price_scale: 100, level_scaled: 335_840, quote_scaled: 335_842, side: 'ask', direction: 'up' }
    expect(said('R24', measured, 1)).toBe('XAUUSD: the Ask reached 3358.42 — your price alert at 3358.40.')
    expect(said('R24', { ...measured, side: 'bid', note: 'سقف دیروز' }, 1)).toBe('XAUUSD: the Bid reached 3358.42 — your price alert at 3358.40. “سقف دیروز”')
  })

  it('says Telegram did not take an alert only once both tries failed', () => {
    const send = { alert_id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20', attempts: 2, next_at: null, updated_at: '2026-10-12T12:30:10+03:30' }
    expect(telegramNote({ ...send, state: 'failed', error: 'Telegram answered 401: Unauthorized' }, words)).toBe('Not sent to Telegram: Telegram answered 401: Unauthorized.')
    expect(telegramNote({ ...send, state: 'sent', error: null }, words)).toBeNull()
    expect(telegramNote({ ...send, state: 'pending', attempts: 1, next_at: '2026-10-12T12:30:10+03:30', error: null }, words)).toBeNull()
    expect(telegramNote(undefined, words)).toBeNull()
  })

  it('names a rule it has no sentence for, rather than dropping the alert', () => {
    expect(said('R99', { q: 1 })).toBe('Rule R99 fired.')
  })

  it('prints a figure that is not there as ?, never as a zero that reads as a measurement', () => {
    expect(said('R3', {})).toBe('? has had no stop for ?.')
    expect(said('R1', { day_pnl_minor: 'lots' }, 75)).toBe('Daily loss at 75% of your limit: ? of ?.')
  })
})

describe('alertNotes', () => {
  it('adds how many legs were summed and that the limit was halved, only when they apply', () => {
    expect(alertNotes(alert('R4', { positions: 1, halved_by_drawdown: 0 }), words, 'USD')).toEqual([])
    expect(alertNotes(alert('R4', { positions: 2, halved_by_drawdown: 1 }), words, 'USD')).toEqual([
      '2 positions together.', 'The limit is halved while the account is in drawdown.',
    ])
    expect(alertNotes(alert('R3', { seconds_without_stop: 60 }), words, 'USD')).toEqual([])
  })

  it('adds the day’s other numbers after R15, each only when the day has it', () => {
    const whole = { budget_minor: 100_000, risk_per_trade_minor: 50_000, lock_trigger_minor: 200_000, lock_level_minor: 100_000, halved_by_drawdown: 1, in_drawdown: 1 }
    expect(alertNotes(alert('R15', whole), words, 'USD')).toEqual([
      'Risk per trade 500.00 USD.', 'Profit lock at +2,000.00 USD, keeping 1,000.00 USD.', 'The limit is halved while the account is in drawdown.',
    ])
    expect(alertNotes(alert('R15', { budget_minor: 200_000, halved_by_drawdown: 0, in_drawdown: 0 }), words, 'USD')).toEqual([])
    // R13 carries the lock's level too, under its own trigger's name: it is its sentence, not a note.
    expect(alertNotes(alert('R13', { day_pnl_minor: 200_000, trigger_minor: 200_000, lock_level_minor: 100_000 }), words, 'USD')).toEqual([])
    expect(alertNotes(alert('R14', { open_positions: 3, seconds_left: 300 }), words, 'USD')).toEqual([])
  })
})

describe('pushNote', () => {
  const push = (state: AlertPush['state'], error_code: number | null = null): AlertPush =>
    ({ alert_id: '5b7f0c1e-9a3d-4f61-8e2a-0c4d6b1e7f20', state, line_id: null, error_code, updated_at: '2026-10-12T12:30:00+03:30' })

  it('says why an alert did not reach his phone', () => {
    expect(pushNote(push('unsent', -1), words)).toBe('Not sent to your phone: the recorder did not pick it up in time.')
    expect(pushNote(push('unsent', -2), words)).toBe('Not sent to your phone: the recorder was not answering.')
    expect(pushNote(push('unsent', 4518), words)).toBe('Not sent to your phone: MetaTrader refused it (4518).')
    // Refused with no code given: said as refused, the code as missing — never as a number that was not reported.
    expect(pushNote(push('unsent', -4), words)).toBe('Not sent to your phone: MetaTrader refused it (?).')
  })

  it('says nothing for one that was sent, is on its way, has no push at all, or is on an account with no recorder', () => {
    expect([push('sent'), push('queued'), push('pending'), undefined, push('unsent', -3)].map((one) => pushNote(one, words))).toEqual([null, null, null, null, null])
  })
})

describe('clockOfMinute', () => {
  it('writes a minute of the day as HH:MM', () => {
    expect([0, 59, 540, 1_439].map(clockOfMinute)).toEqual(['00:00', '00:59', '09:00', '23:59'])
  })
})
