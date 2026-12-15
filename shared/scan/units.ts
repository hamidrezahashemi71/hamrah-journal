import { formatMinorForInput } from '../money.ts'
import { formatScaled } from '../price.ts'
import { brokerTimeText } from './bars-csv.ts'

/**
 * **The snapshot's units, from ONE offset per look** (SCAN-1, D-1193; the plan's §4.2). Every figure the journal holds as an
 * integer is printed here as a decimal string — nothing is a float (rule 1) — and every moment from the two offsets the look
 * measured once: his clock's for an instant, the broker's for a broker time. Never `nowIsoWithOffset`, which takes the
 * offset of each date anew: a file whose instants straddle a change of the machine's offset would disagree with itself.
 */
export interface LookOffsets {
  readonly brokerOffsetMinutes: number
  readonly localOffsetMinutes: number
}

const MINUTE_MS = 60_000
const pad = (value: number, width = 2): string => String(value).padStart(width, '0')

/** An instant at his offset, to the second, `2026-12-09T13:42:05+03:30`. */
export function instantText(ms: number, localOffsetMinutes: number): string {
  const at = new Date(Math.floor(ms / 1000) * 1000 + localOffsetMinutes * MINUTE_MS)
  const sign = localOffsetMinutes < 0 ? '-' : '+'
  const offset = Math.abs(localOffsetMinutes)
  const calendar = `${pad(at.getUTCFullYear(), 4)}-${pad(at.getUTCMonth() + 1)}-${pad(at.getUTCDate())}`
  return `${calendar}T${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}:${pad(at.getUTCSeconds())}${sign}${pad(Math.trunc(offset / 60))}:${pad(offset % 60)}`
}

/** The broker's wall clock at an instant, `2026-12-09 12:12:05`. */
export function brokerTextAt(ms: number, brokerOffsetMinutes: number): string {
  return brokerTimeText(Math.floor(ms / 1000) + brokerOffsetMinutes * 60)
}

/** The instant of a broker time (seconds on the broker's wall clock), in ms. */
export function msOfBrokerTime(brokerTime: number, brokerOffsetMinutes: number): number {
  return (brokerTime - brokerOffsetMinutes * 60) * 1000
}

export const money = (minor: number): string => formatMinorForInput(minor)
export const moneyOrNull = (minor: number | null): string | null => (minor === null ? null : money(minor))
/** Lots, from hundredths of a lot, `0.25`. */
export const lots = (hundredths: number): string => formatScaled(hundredths, 100)
/** A percent, from basis points, `1.00`. */
export const percent = (bp: number): string => formatScaled(bp, 100)
/** An R multiple, from hundredths, `-0.39`. */
export const rMultiple = (hundredths: number): string => formatScaled(hundredths, 100)

/** A price at a scale, or null when either is missing — an account that does not define the symbol prints no price. */
export function priceOrNull(scaled: number | null, priceScale: number | null): string | null {
  return scaled === null || priceScale === null ? null : formatScaled(scaled, priceScale)
}

export function mapOrNull<T, R>(value: T | null, map: (value: T) => R): R | null {
  return value === null ? null : map(value)
}
