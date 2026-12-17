import type { ReactNode } from 'react'

import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { partsOf } from '../../../shared/live-guard/r17-reason.ts'
import { NEWS_WINDOW_AFTER_MINUTES } from '../../../shared/news/news-alerts.ts'
import { bpText } from '../../../shared/live-guard/prop.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { AlertEvent, Measured } from '../../../shared/schemas/alert-event.ts'
import { PUSH_UNSENT, type AlertPush } from '../../../shared/schemas/alert-push.ts'
import { MoodSchema } from '../../../shared/schemas/day-mood.ts'
import type { TelegramSend } from '../../../shared/schemas/telegram-send.ts'
import type { Words } from '../../app/locale/words.ts'
import { durationText } from '../cards/kinds/trade/stops/stopLines.ts'
import { VEIL } from '../day-rules/veil.ts'
import { formatLots } from '../cards/risk/format.ts'
import type en from './locale/en.ts'
import { ceilingLimitsNote, r30Text, r31Text } from './ceilingText.ts'
import { propLimitsNote, r27Text, r28Text } from './propText.ts'

/**
 * **An alert's figures, as its sentence** (5L-A). Pure: the stored `measured` object in, the locale's sentence out.
 *
 * `measured` is whatever the rule recorded when it fired, read back from the table — so every figure is looked up by
 * name and **a figure that is not there prints as `?`**, never as a zero that would read as a measurement. A rule
 * this screen has no sentence for is still named: an alert is never dropped for being unfamiliar.
 */
type GuardWords = Words<typeof en>

const MISSING = '?'

const numberOf = (measured: Measured, key: string): number | null => {
  const value = measured[key]
  return typeof value === 'number' ? value : null
}
const textOf = (measured: Measured, key: string): string => {
  const value = measured[key]
  return value === undefined ? MISSING : String(value)
}

/** `minute` of a day as `HH:MM`. */
export function clockOfMinute(minute: number): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`
}

/**
 * **The figures that tell the day's outcome or the balance** (G8, D-667): with the balance hidden for the day they read
 * «••••» on screen. A limit, a risk or a budget is an operating number and stays. Telegram and the phone never veil.
 */
const OUTCOME_KEYS: ReadonlySet<string> = new Set(['day_pnl_minor', 'loss_minor', 'net_minor', 'drawdown_minor', 'peak_balance_minor', 'lock_trigger_minor', 'lock_level_minor'])
const LOCK_KEYS: ReadonlySet<string> = new Set(['lock_trigger_minor', 'lock_level_minor'])

export function alertText(alert: AlertEvent, words: GuardWords, currency: string, veiled = false): ReactNode {
  const { measured } = alert
  const figure = (key: string, format: (value: number) => string): string => {
    const value = numberOf(measured, key)
    if (veiled && OUTCOME_KEYS.has(key)) return VEIL
    return value === null ? MISSING : format(value)
  }
  /** A loss is said as an amount: "a loss of 40.35", not "of −40.35". */
  const money = (key: string): string => figure(key, (minor) => `${formatMinor(Math.abs(minor))} ${currency}`)
  /** A day's result keeps its sign: "+152.30", "−91.35" — the one figure here that is not said as an amount. */
  const signed = (key: string): string => figure(key, (minor) => `${minor < 0 ? '−' : minor > 0 ? '+' : ''}${formatMinor(Math.abs(minor))} ${currency}`)
  const count = (key: string): string => figure(key, String)
  const duration = (key: string): string => figure(key, (seconds) => durationText(seconds, words.units))
  const clock = (key: string): string => figure(key, clockOfMinute)
  const symbol = textOf(measured, 'symbol')
  const scale = numberOf(measured, 'price_scale')
  const price = (key: string): string => (scale === null || scale <= 0 ? MISSING : figure(key, (scaled) => formatScaled(scaled, scale)))
  /** A broker time as `HH:MM` on the broker's clock, and on his — the alert's own two stamps give the offset between them. */
  const broker = (key: string): string => figure(key, (unix) => brokerStampIso(unix).slice(11, 16))
  const local = (key: string, plusSeconds: number): string => figure(key, (unix) => brokerStampIso(unix + plusSeconds + localMinusBroker(alert)).slice(11, 16))

  // R11 judges a leg's risk with what closing it will cost (D-421); a row stored before that holds the distance alone.
  const risk = numberOf(measured, 'risk_minor')
  const legRisk = risk === null ? MISSING : `${formatMinor(risk + (numberOf(measured, 'exit_cost_minor') ?? 0))} ${currency}`

  const contextName = (value: unknown): string => (value === 'UP' || value === 'DOWN' || value === 'RANGE' ? words.dayContext[value] : MISSING)

  const sentences: Record<string, () => ReactNode> = {
    R1: () => words.rule.R1(String(alert.step), money('day_pnl_minor'), money('limit_minor')),
    R2: () => words.rule.R2(symbol, figure('volume_lots_hundredths', formatLots)),
    R3: () => words.rule.R3(symbol, duration('seconds_without_stop')),
    R4: () => words.rule.R4(symbol, measured.direction === 'SHORT' ? words.side.SHORT : words.side.LONG, money('risk_minor'), money('limit_minor')),
    R5: () => words.rule.R5(symbol, duration('seconds_after_loss'), money('loss_minor'), count('window_minutes')),
    // D-662: at his most, the day is over; past it, over the day's most — read off the figures, so a row stored before
    // the ruling (always past it) reads right too.
    R6: () => (numberOf(measured, 'trades') === numberOf(measured, 'max_trades_per_day') ? words.rule.R6 : words.rule.R6over)(count('trades'), count('max_trades_per_day')),
    R7: () => words.rule.R7(symbol, clock('local_minute'), clock('allowed_from_minute'), clock('allowed_to_minute')),
    R8: () => words.rule.R8(money('drawdown_minor'), money('peak_balance_minor')),
    R9: () => words.rule.R9(money('used_minor'), money('budget_minor')),
    R10: () => words.rule.R10(symbol, count('leg_index')),
    R11: () => words.rule.R11(symbol, count('leg_index'), legRisk, money('allowed_risk_minor')),
    R12: () => words.rule.R12(symbol, count('adds'), count('max_adds')),
    R13: () => words.rule.R13(money('day_pnl_minor'), money('lock_level_minor')),
    R13a: () => words.rule.R13a(money('lock_level_minor')),
    R13b: () => words.rule.R13b(symbol, figure('volume_lots_hundredths', formatLots)),
    R14: () => words.rule.R14(count('open_positions'), duration('seconds_left')),
    // A day with only the prop limits set has no budget to say: its limits follow as the note (PROP-1).
    R15: () => (numberOf(measured, 'budget_minor') === null && PROP_DAY_KEYS.some((key) => measured[key] !== undefined) ? words.prop.dayStart : words.rule.R15(money('budget_minor'))),
    R16: () => words.rule.R16(symbol, price('from_scaled'), price('to_scaled')),
    R17: () => words.rule.R17(symbol, clock('local_minute'), partsOf(measured.missing).map((part) => words.missing[part])),
    R18: () => words.rule.R18(signed('net_minor'), count('alerts'), count('without_reason')),
    // A look that itself failed names no position (`recording.ts`): its own sentence, never one with two blanks in it.
    R19: () => (measured.reason === 'recording-failed' ? words.rule.R19failed : words.rule.R19(symbol, count('position'))),
    R20: () => words.rule.R20(symbol),
    // A picture missing at a fill (5L-C): no chart of that timeframe open, or MetaTrader's error.
    R21: () => {
      const frame = textOf(measured, 'frame')
      const side = measured.side === 'exit' ? words.shotSide.exit : measured.side === 'entry' ? words.shotSide.entry : MISSING
      return measured.reason === 'failed' ? words.rule.R21failed(frame, symbol, side, count('error')) : words.rule.R21noChart(frame, symbol, side)
    },
    // 5L-D: a high-impact release, at his own clock first and the broker's beside it; its window closes 15 minutes after.
    R22: () => words.rule.R22(textOf(measured, 'currency'), textOf(measured, 'event'), String(alert.step), local('at_broker_unix', 0), broker('at_broker_unix')),
    R23: () => words.rule.R23(textOf(measured, 'currency'), textOf(measured, 'event'), local('at_broker_unix', 0), local('at_broker_unix', NEWS_WINDOW_AFTER_MINUTES * 60)),
    R24: () => words.rule.R24(symbol, measured.side === 'bid' ? 'Bid' : 'Ask', price('quote_scaled'), price('level_scaled'), typeof measured.note === 'string' ? measured.note : null),
    // CTX-1: against the day's context, over base × w_ctx; and a fill on a day with no context.
    R25: () => words.rule.R25(symbol, measured.direction === 'SHORT' ? words.side.SHORT : words.side.LONG, contextName(measured.context), figure('volume_lots_hundredths', formatLots), figure('allowed_lots_hundredths', formatLots)),
    R26: () => words.rule.R26(symbol, measured.direction === 'SHORT' ? words.side.SHORT : words.side.LONG),
    // PROP-1: the prop firm's two limits, by the state each moved to (`propText.ts`).
    R27: () => r27Text(alert, words),
    R28: () => r28Text(alert, words),
    // GREEN-2: a mood that ends the day (Q1).
    R29: () => { const mood = MoodSchema.safeParse(measured.mood); return words.rule.R29(mood.success ? mood.data : null) },
    // PROP-2: the prop firm's ceilings, by the state each moved to (`ceilingText.ts`).
    R30: () => r30Text(alert, words, money),
    R31: () => r31Text(alert, words),
    // RISK-FRAME-1 (D-1207): a symbol's realized loss at the day cap he typed for it — the loss veils, the cap does not.
    R33: () => words.rule.R33(symbol, money('loss_minor'), money('cap_minor'), figure('cap_bp', (bp) => `${bpText(bp)}%`)),
  }
  return (sentences[alert.rule] ?? (() => words.rule.other(alert.rule)))()
}

/** What R15 carries on a day with only prop rules set — PROP-1's basis, or either of PROP-2's ceilings. */
const PROP_DAY_KEYS = ['prop_basis', 'prop_daily_dd_max_bp', 'prop_total_dd_max_bp'] as const

/**
 * **His wall clock minus the broker's, in seconds, when the alert fired**: its `occurred_at` (with his offset) and its
 * `broker_time` (the broker's wall clock) are the same instant, so their wall clocks differ by exactly that.
 */
function localMinusBroker(alert: Pick<AlertEvent, 'occurred_at' | 'broker_time'>): number {
  const wall = (stamp: string): number => Date.parse(`${stamp.slice(0, 19)}Z`) / 1000
  return wall(alert.occurred_at) - wall(alert.broker_time)
}

/** What follows an alert that Telegram did not take after its retry (5L-D part C) — null when it did, or is still trying. */
export function telegramNote(send: TelegramSend | undefined, words: GuardWords): ReactNode {
  return send?.state === 'failed' && send.error !== null ? words.telegramFailed(send.error) : null
}

/**
 * **What follows an alert that did not reach his phone** (5L-A-2) — null when it did, when it is still on its way, and
 * on an account with no recorder at all: that is said once, on the guard's own line, not under every alert.
 */
export function pushNote(push: AlertPush | undefined, words: GuardWords): ReactNode {
  if (push?.state !== 'unsent' || push.error_code === null || push.error_code === PUSH_UNSENT.noReader) return null
  if (push.error_code === PUSH_UNSENT.expired) return words.push.expired
  if (push.error_code === PUSH_UNSENT.readerSilent) return words.push.silent
  return words.push.refused(push.error_code > 0 ? String(push.error_code) : MISSING)
}

/**
 * What follows a sentence, each read off the figure that carries it and never off the rule's id: how many legs were
 * summed (R4, R9), the day's other numbers (R15's `risk_per_trade_minor`, `lock_trigger_minor` and prop limits), and that a limit
 * was halved.
 */
export function alertNotes(alert: AlertEvent, words: GuardWords, currency: string, veiled = false): ReactNode[] {
  const { measured } = alert
  const money = (key: string): string | null => {
    const minor = numberOf(measured, key)
    // G8 (D-667): the profit lock's two figures are day P/L — veiled with the outcome, as the strip says them in %.
    if (minor !== null && veiled && LOCK_KEYS.has(key)) return VEIL
    return minor === null ? null : `${formatMinor(Math.abs(minor))} ${currency}`
  }
  const legs = numberOf(measured, 'positions')
  const [perTrade, trigger, level] = [money('risk_per_trade_minor'), money('lock_trigger_minor'), money('lock_level_minor')]
  return [
    ...(legs !== null && legs > 1 ? [words.legs(String(legs))] : []),
    ...(perTrade !== null ? [words.perTrade(perTrade)] : []),
    ...(trigger !== null && level !== null ? [words.lockAt(trigger, level)] : []),
    ...propLimitsNote(measured, words),
    ...ceilingLimitsNote(measured, words),
    ...(numberOf(measured, 'halved_by_drawdown') === 1 ? [words.halved] : []),
  ]
}
