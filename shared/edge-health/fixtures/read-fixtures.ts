import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { parseDecimalToScaled } from '../../price.ts'
import type { OhlcBar } from '../../sp2l/bars.ts'
import type { Spread } from '../walk.ts'

/**
 * **SIG-C's oracle, read** (D-886) — test support only. His two FeneFX exports (the October one is SIG-A's fixture, read
 * from there) and `pyramid_run.py`'s own outputs, each pinned by its sha256 in `README.md` and `fixture.test.ts`.
 *
 * Prices are read as digits, never through a float: bars at FeneFX's XAUUSD scale of 1000, and the reference's derived
 * floats (an SL of `4157.509999999999`) to the millionth — exact integers, enough to bound every difference.
 */

export const PRICE_SCALE = 1000
export const MICRO = 1_000_000

const here = (name: string): URL => new URL(`./${name}`, import.meta.url)
const october = (name: string): URL => new URL(`../../sp2l/fixtures/${name}`, import.meta.url)

export const FILES = {
  augSep: here('XAUUSD_M1_202608040105_202609282012.csv'),
  october: october('XAUUSD_M1_202610050105_202610211918.csv'),
  trades: here('pyr_rr2.0_max2_trades.csv'),
  days: here('pyr_rr2.0_max2_account_days.csv'),
  contexts: here('pyr_rr2.0_max2_day_context_at_0930.csv'),
  octTrades: here('oct_trades.csv'),
  octDays: here('oct_account_days.csv'),
} as const

export const sha256Of = (file: URL): string => createHash('sha256').update(readFileSync(file)).digest('hex')

const lines = (file: URL): readonly string[] => readFileSync(file, 'utf8').split(/\r?\n/).filter((line) => line.length > 0)

/** `2026.08.04 01:05:00` or `2026-08-05 12:00:00` — the broker's wall clock — as broker unix. */
export function brokerUnixOf(stamp: string): number {
  const [date = '', time = ''] = stamp.split(/[ \t]/)
  const [year = 0, month = 0, day = 0] = date.split(/[.-]/).map(Number)
  const [hours = 0, minutes = 0, seconds = 0] = time.split(':').map(Number)
  return Date.UTC(year, month - 1, day, hours, minutes, seconds) / 1000
}

export interface FixtureBars {
  readonly bars: readonly OhlcBar[]
  /** The file's `<SPREAD>` at each row: MetaTrader points, which at 3 digits are the scaled price — the script's `/1000`. */
  readonly spreads: readonly number[]
}

/** The MetaTrader "Export Bars" files, in order, as the script's `concat(...).drop_duplicates("t").sort_values("t")`. */
export function readBars(files: readonly URL[]): FixtureBars {
  const price = (text: string): number => parseDecimalToScaled(text, PRICE_SCALE, 'price')
  const byTime = new Map<number, { bar: OhlcBar; spread: number }>()
  for (const file of files) {
    for (const line of lines(file).slice(1)) {
      const [date = '', time = '', open = '', high = '', low = '', close = '', , , spread = ''] = line.split('\t')
      const at = brokerUnixOf(`${date} ${time}`)
      if (!byTime.has(at)) byTime.set(at, { bar: { time: at, open: price(open), high: price(high), low: price(low), close: price(close) }, spread: Number(spread) })
    }
  }
  const rows = [...byTime.values()].sort((a, b) => a.bar.time - b.bar.time)
  return { bars: rows.map((row) => row.bar), spreads: rows.map((row) => row.spread) }
}

export const spreadAtRow = (spreads: readonly number[]) => (row: number): Spread => ({ num: spreads[row] ?? 0, den: 1 })

/** A decimal written by Python, signed, to `scale` (truncated past it): `-102.46` at 100 is −10246. */
export function decimalOf(text: string, scale: number): number {
  const negative = text.startsWith('-')
  const [whole = '', fraction = ''] = (negative ? text.slice(1) : text).split('.')
  const digits = String(scale).length - 1
  const value = parseDecimalToScaled(`${whole}.${fraction.slice(0, digits).padEnd(digits, '0')}`, scale, 'reference figure')
  return negative ? -value : value
}

/** A CSV with a header, read by column name. */
function rows(file: URL): readonly Readonly<Record<string, string>>[] {
  const [header = '', ...body] = lines(file)
  const names = header.split(',')
  return body.map((line) => Object.fromEntries(line.split(',').map((value, index) => [names[index] ?? '', value])))
}

export interface ReferenceTrade {
  readonly day: string
  readonly side: string
  readonly signal_time: number
  readonly fill_time: number
  readonly exit_time: number
  readonly e1_scaled: number
  readonly sl_micro: number
  readonly tp_micro: number
  readonly risk_micro: number
  readonly lots_hundredths: number
  readonly added: boolean
  readonly leg2_time: number | null
  readonly lots2_hundredths: number
  readonly outcome: string
  readonly exit_micro: number
  readonly r_hundredths: number
  readonly net_minor: number
  readonly day_open_minor: number
}

export const readReferenceTrades = (file: URL): readonly ReferenceTrade[] => rows(file).map((row) => ({
  day: row.day ?? '',
  side: row.side ?? '',
  signal_time: brokerUnixOf(row.signal_t ?? ''),
  fill_time: brokerUnixOf(row.fill_t ?? ''),
  exit_time: brokerUnixOf(row.exit_t ?? ''),
  e1_scaled: decimalOf(row.e1 ?? '', PRICE_SCALE),
  sl_micro: decimalOf(row.sl ?? '', MICRO),
  tp_micro: decimalOf(row.tp ?? '', MICRO),
  risk_micro: decimalOf(row.risk ?? '', MICRO),
  lots_hundredths: decimalOf(row.lots ?? '', 100),
  added: row.added === 'True',
  leg2_time: (row.leg2_t ?? '') === '' ? null : brokerUnixOf(row.leg2_t ?? ''),
  lots2_hundredths: decimalOf(row.lots2 ?? '', 100),
  outcome: row.outcome ?? '',
  exit_micro: decimalOf(row.exit_px ?? '', MICRO),
  r_hundredths: decimalOf(row.R ?? '', 100),
  net_minor: decimalOf(row.net ?? '', 100),
  day_open_minor: decimalOf(row.bal_sod ?? '', 100),
}))

export interface ReferenceDay {
  readonly day: string
  readonly trades: number
  readonly balance_minor: number
}

export const readReferenceDays = (file: URL): readonly ReferenceDay[] => rows(file).map((row) => {
  if (row.balance === undefined) throw new Error(`${row.day ?? '?'}: no balance in the reference's account_days`)
  return { day: row.day ?? '', trades: Number(row.n), balance_minor: decimalOf(row.balance, 100) }
})

export const readReferenceContexts = (): readonly { readonly day: string; readonly ctx: string }[] =>
  rows(FILES.contexts).map((row) => ({ day: row.day ?? '', ctx: row.ctx ?? '' }))
