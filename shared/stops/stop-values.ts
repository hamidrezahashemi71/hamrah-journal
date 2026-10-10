import { brokerStampIso } from '../broker-clock.ts'
import { decimalProblem, parseDecimalToScaled } from '../price.ts'
import type { RecorderEvent } from './recorder-file.ts'
import type { StopPair } from './stop-evidence.ts'

/**
 * **The values the stop sources share** (split out of `stop-evidence.ts` on 23C-2, when that file reached the ~250-line
 * rule): a decimal read at the instrument's scale, a recorder line's pair, and a broker stamp's day. Pure.
 */

export function pairOf(event: RecorderEvent, scale: number): StopPair | null {
  const stop = scaledOf(event.sl, scale)
  const target = scaledOf(event.tp, scale)
  if (stop === 'unreadable' || target === 'unreadable') return null
  return { stop_scaled: stop, target_scaled: target }
}

/**
 * A decimal string at the instrument's scale, exactly. `0` means none set, and anything finer than the scale is
 * unreadable. Trailing zeros are not finer: the EA writes 8 decimals when it cannot read a symbol's digits (D-314).
 */
export function scaledOf(text: string, scale: number): number | null | 'unreadable' {
  const exact = text.includes('.') ? text.replace(/0+$/, '').replace(/\.$/, '') : text
  if (decimalProblem(exact, scale) !== null) return 'unreadable'
  const value = parseDecimalToScaled(exact, scale, 'stop')
  return value === 0 ? null : value
}

/** The broker's calendar day of a broker stamp in milliseconds: the digits `brokerStampIso` writes. */
export function brokerDayOf(brokerTimeMsc: number): string {
  return brokerStampIso(Math.floor(brokerTimeMsc / 1000)).slice(0, 10)
}
