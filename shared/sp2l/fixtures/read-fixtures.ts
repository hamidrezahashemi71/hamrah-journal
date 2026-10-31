import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

import { parseDecimalToScaled } from '../../price.ts'
import type { OhlcBar } from '../bars.ts'

/**
 * **The October fixture, read** (SIG-A item 4, D-854) — test support only. Each file is a verbatim copy from
 * `C:\Forex Trading\sp2l_v2_mini\` (or made by his own scripts), and its sha256 is pinned in `README.md` and in
 * `fixture.test.ts`, so a copy that drifted from his is red before any figure is compared.
 *
 * Prices are read as digits (`parseDecimalToScaled`), never through a float: the bars at FeneFX's XAUUSD scale of 1000.
 * The reference's derived floats (an SL of `4155.245714285714`) are read to the millionth — enough to compare within
 * one tick (a thousandth) and still an exact integer.
 */

export const PRICE_SCALE = 1000
export const MICRO = 1_000_000

const at = (name: string): URL => new URL(`./${name}`, import.meta.url)

export const FILES = {
  bars: 'XAUUSD_M1_202610050105_202610211918.csv',
  trades: 'XAUUSD_M1_202610050105_202610211918_sp2l_trades.csv',
  hits: 'sp2l_hits_reference.csv',
  contexts: 'day_context_at_0930_2026-10.csv',
} as const

export function sha256Of(name: string): string {
  return createHash('sha256').update(readFileSync(at(name))).digest('hex')
}

const lines = (name: string): readonly string[] => readFileSync(at(name), 'utf8').split(/\r?\n/).filter((line) => line.length > 0)

/** `2026.10.05` + `01:05:00` — the broker's wall clock — as broker unix. */
function brokerUnix(date: string, time: string): number {
  const [year = 0, month = 0, day = 0] = date.split(/[.-]/).map(Number)
  const [hours = 0, minutes = 0, seconds = 0] = time.split(':').map(Number)
  return Date.UTC(year, month - 1, day, hours, minutes, seconds) / 1000
}

/** The MetaTrader "Export Bars" file: `<DATE> <TIME> <OPEN> <HIGH> <LOW> <CLOSE> …`, tab-separated. */
export function readOctoberBars(): readonly OhlcBar[] {
  const price = (text: string): number => parseDecimalToScaled(text, PRICE_SCALE, 'price')
  return lines(FILES.bars).slice(1).map((line) => {
    const [date = '', time = '', open = '', high = '', low = '', close = ''] = line.split('\t')
    return { time: brokerUnix(date, time), open: price(open), high: price(high), low: price(low), close: price(close) }
  })
}

/** A non-negative decimal written by Python, to the millionth (truncated): `4155.245714285714` → 4155245714. */
export function microOf(text: string): number {
  const [whole = '', fraction = ''] = text.split('.')
  return parseDecimalToScaled(`${whole}.${fraction.slice(0, 6).padEnd(6, '0')}`, MICRO, 'reference price')
}

export interface ReferenceHit {
  readonly signal_t: string
  readonly side: string
  readonly e1: string
  readonly sl: string
}

/** A CSV with a header, read by column name. */
function rows(name: string): readonly Readonly<Record<string, string>>[] {
  const [header = '', ...body] = lines(name)
  const names = header.split(',')
  return body.map((line) => Object.fromEntries(line.split(',').map((value, index) => [names[index] ?? '', value])))
}

export const readReferenceHits = (): readonly ReferenceHit[] => rows(FILES.hits).map((row) => ({ signal_t: row.signal_t ?? '', side: row.side ?? '', e1: row.e1 ?? '', sl: row.sl ?? '' }))
export const readTrades = (): readonly ReferenceHit[] => rows(FILES.trades).map((row) => ({ signal_t: row.signal_t ?? '', side: row.side ?? '', e1: row.e1 ?? '', sl: row.sl ?? '' }))

export interface ReferenceContext {
  readonly day: string
  readonly ratio: string
  readonly move_atr: string
  readonly ctx: string
}

export const readContexts = (): readonly ReferenceContext[] => rows(FILES.contexts).map((row) => ({ day: row.day ?? '', ratio: row.ratio ?? '', move_atr: row.move_atr ?? '', ctx: row.ctx ?? '' }))
