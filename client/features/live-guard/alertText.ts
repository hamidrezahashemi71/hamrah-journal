import type { ReactNode } from 'react'

import { formatMinor } from '../../../shared/money.ts'
import type { AlertEvent, Measured } from '../../../shared/schemas/alert-event.ts'
import { PUSH_UNSENT, type AlertPush } from '../../../shared/schemas/alert-push.ts'
import type { Words } from '../../app/locale/words.ts'
import { durationText } from '../cards/kinds/trade/stops/stopLines.ts'
import { formatLots } from '../cards/risk/format.ts'
import type en from './locale/en.ts'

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

export function alertText(alert: AlertEvent, words: GuardWords, currency: string): ReactNode {
  const { measured } = alert
  const figure = (key: string, format: (value: number) => string): string => {
    const value = numberOf(measured, key)
    return value === null ? MISSING : format(value)
  }
  /** A loss is said as an amount: "a loss of 40.35", not "of −40.35". */
  const money = (key: string): string => figure(key, (minor) => `${formatMinor(Math.abs(minor))} ${currency}`)
  const count = (key: string): string => figure(key, String)
  const duration = (key: string): string => figure(key, (seconds) => durationText(seconds, words.units))
  const clock = (key: string): string => figure(key, clockOfMinute)
  const symbol = textOf(measured, 'symbol')

  const sentences: Record<string, () => ReactNode> = {
    R1: () => words.rule.R1(String(alert.step), money('day_pnl_minor'), money('limit_minor')),
    R2: () => words.rule.R2(symbol, figure('volume_lots_hundredths', formatLots)),
    R3: () => words.rule.R3(symbol, duration('seconds_without_stop')),
    R4: () => words.rule.R4(symbol, measured.direction === 'SHORT' ? words.side.SHORT : words.side.LONG, money('risk_minor'), money('limit_minor')),
    R5: () => words.rule.R5(symbol, duration('seconds_after_loss'), money('loss_minor'), count('window_minutes')),
    R6: () => words.rule.R6(count('trades'), count('max_trades_per_day')),
    R7: () => words.rule.R7(symbol, clock('local_minute'), clock('allowed_from_minute'), clock('allowed_to_minute')),
    R8: () => words.rule.R8(money('drawdown_minor'), money('peak_balance_minor')),
  }
  return (sentences[alert.rule] ?? (() => words.rule.other(alert.rule)))()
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

/** What follows R4's sentence: how many legs were summed, and whether the limit was halved. */
export function alertNotes(alert: AlertEvent, words: GuardWords): ReactNode[] {
  const legs = numberOf(alert.measured, 'positions')
  return [
    ...(legs !== null && legs > 1 ? [words.legs(String(legs))] : []),
    ...(numberOf(alert.measured, 'halved_by_drawdown') === 1 ? [words.halved] : []),
  ]
}
