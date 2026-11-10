import { readFileSync, writeFileSync } from 'node:fs'

import { brokerStampIso } from '../../../shared/broker-clock.ts'
import type { Spread } from '../../../shared/edge-health/walk.ts'
import { formatScaled, parseDecimalToScaled } from '../../../shared/price.ts'
import type { OhlcBar } from '../../../shared/sp2l/bars.ts'

/**
 * **M1 bar files as `sp2l_v2_mini`'s `load()` reads them** (SIG-C-SHADOW research, D-953) — research only, never the server.
 *
 * Two forms, the script's own: MetaTrader's "Export Bars" (`<DATE> <TIME> <OPEN> <HIGH> <LOW> <CLOSE> <TICKVOL> <VOL>
 * <SPREAD>`, tab-separated, the spread in points) and a CSV `time,open,high,low,close[,spread]` (the spread in price units).
 * Several files are joined, sorted, and a minute held twice keeps its first row — `pd.concat(...).drop_duplicates("t")`.
 * A spread in points is read as `load()` reads it: divided by 1000 when the file's median exceeds 10.
 */

export interface BarFiles {
  readonly bars: readonly OhlcBar[]
  /** Each row's spread, when every file read carries one; else undefined (the candidate's 0.30 then applies). */
  readonly spreadAt?: (row: number) => Spread
}

interface Row {
  readonly bar: OhlcBar
  readonly spread: Spread | null
}

const unixOf = (date: string, time: string): number => {
  const [year = 0, month = 0, day = 0] = date.split(/[.-]/).map(Number)
  const [hours = 0, minutes = 0, seconds = 0] = time.split(':').map(Number)
  return Date.UTC(year, month - 1, day, hours, minutes, seconds) / 1000
}

/** A file saved with a byte-order mark reads as one without it. */
const withoutBom = (text: string): string => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text)

function readOne(path: string, scale: number): Row[] {
  const [header = '', ...lines] = withoutBom(readFileSync(path, 'utf8')).split(/\r?\n/).filter((line) => line.trim() !== '')
  const price = (text: string): number => parseDecimalToScaled(text, scale, `a price in ${path}`)
  if (header.startsWith('<DATE>')) {
    const points = lines.map((line) => Number(line.split('\t')[8] ?? 'NaN'))
    const sorted = points.filter(Number.isInteger).sort((a, b) => a - b)
    const perThousand = (sorted[Math.floor(sorted.length / 2)] ?? 0) > 10
    return lines.map((line, index) => {
      const [date = '', time = '', open = '', high = '', low = '', close = ''] = line.split('\t')
      const point = points[index] as number
      const spread = Number.isInteger(point) ? { num: point * scale, den: perThousand ? 1000 : 1 } : null
      return { bar: { time: unixOf(date, time), open: price(open), high: price(high), low: price(low), close: price(close) }, spread }
    })
  }
  if (!header.toLowerCase().startsWith('time')) throw new Error(`${path}: neither an MT5 export nor a time,open,… CSV`)
  return lines.map((line) => {
    const [stamp = '', open = '', high = '', low = '', close = '', spread] = line.split(',')
    const [date = '', time = ''] = stamp.split(' ')
    return { bar: { time: unixOf(date, time), open: price(open), high: price(high), low: price(low), close: price(close) }, spread: spread === undefined ? null : { num: price(spread), den: 1 } }
  })
}

/** The files' bars at `scale`, joined in time order, first row of a minute kept; broker days `[from, to]` when given. */
export function readBarFiles(paths: readonly string[], scale: number, from?: string, to?: string): BarFiles {
  const byTime = new Map<number, Row>()
  for (const path of paths) for (const row of readOne(path, scale)) if (!byTime.has(row.bar.time)) byTime.set(row.bar.time, row)
  const rows = [...byTime.values()].sort((a, b) => a.bar.time - b.bar.time).filter(({ bar }) => {
    const day = brokerStampIso(bar.time).slice(0, 10)
    return (from === undefined || day >= from) && (to === undefined || day <= to)
  })
  const spreads = rows.map((row) => row.spread)
  const every = spreads.every((spread) => spread !== null)
  return { bars: rows.map((row) => row.bar), ...(every && rows.length > 0 ? { spreadAt: (row: number) => spreads[row] as Spread } : {}) }
}

/** `time,open,high,low,close` at `scale` — the CSV form `load()` reads, with no spread column (MetaTrader's `/bars` has none). */
export function writeBarsCsv(path: string, bars: readonly OhlcBar[], scale: number): void {
  const price = (scaled: number): string => formatScaled(scaled, scale)
  const lines = bars.map((bar) => [brokerStampIso(bar.time).replace('T', ' '), price(bar.open), price(bar.high), price(bar.low), price(bar.close)].join(','))
  writeFileSync(path, ['time,open,high,low,close', ...lines, ''].join('\n'))
}
