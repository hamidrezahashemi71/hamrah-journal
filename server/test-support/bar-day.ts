import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * **A bar-file day for the replay, written to a temporary folder** (SIM-1): an M1 export in MetaTrader's own format
 * (`bar_file.py`, D-729) and the replay config that plays it. Prices are integers at two digits here and written as
 * the export writes them — three decimals, tab-separated, CRLF.
 */
export interface BarRow {
  /** Broker-clock seconds of the bar's opening minute (SIM-K1). */
  readonly time: number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
  /** Points; omitted rows are written without the column (the configured constant then applies, SIM-B4). */
  readonly spread?: number
}

export const SIM_SYMBOL = {
  name: 'XAUUSD', digits: 2, value_per_unit_minor: 1000, contract_value_per_unit_minor: 10000, lot_step: 1, min_lot: 1,
  max_lot: 10000, currency_profit: 'USD', tick_value_symmetric: true,
} as const

export const SIM_ACCOUNT = { number: 10000001, server: 'SIM-Server', company: 'SIM Broker', currency: 'USD', balance_minor: 1_000_000 } as const

const pad = (value: number): string => String(value).padStart(2, '0')
const price = (scaled: number): string => `${String(Math.floor(scaled / 100))}.${pad(scaled % 100)}0`

export function exportText(rows: readonly BarRow[]): string {
  const withSpread = rows.every((row) => row.spread !== undefined)
  const header = ['<DATE>', '<TIME>', '<OPEN>', '<HIGH>', '<LOW>', '<CLOSE>', '<TICKVOL>', '<VOL>', ...(withSpread ? ['<SPREAD>'] : [])]
  const lines = rows.map((row) => {
    const at = new Date(row.time * 1000)
    const date = `${String(at.getUTCFullYear())}.${pad(at.getUTCMonth() + 1)}.${pad(at.getUTCDate())}`
    const time = `${pad(at.getUTCHours())}:${pad(at.getUTCMinutes())}:00`
    const cells = [date, time, price(row.open), price(row.high), price(row.low), price(row.close), '10', '0']
    return [...cells, ...(withSpread ? [String(row.spread)] : [])].join('\t')
  })
  return [header.join('\t'), ...lines].map((line) => `${line}\r\n`).join('')
}

export interface BarDay {
  readonly config: string
  readonly folder: string
  remove(): void
}

export function writeBarDay(rows: readonly BarRow[], day: string, options: { spreadFallback?: number; offsetMinutes?: number; slippagePoints?: number } = {}): BarDay {
  const folder = mkdtempSync(join(tmpdir(), 'hamrah-sim-day-'))
  const bars = join(folder, 'XAUUSD_M1.csv')
  writeFileSync(bars, exportText(rows), 'ascii')
  const config = join(folder, 'sim-replay.json')
  writeFileSync(config, JSON.stringify({
    v: 1, bars, day, broker_offset_minutes: options.offsetMinutes ?? 180, spread_points_fallback: options.spreadFallback ?? 25,
    account: SIM_ACCOUNT, symbol: SIM_SYMBOL, ...(options.slippagePoints === undefined ? {} : { slippage_points: options.slippagePoints }),
  }))
  return { config, folder, remove: () => { rmSync(folder, { recursive: true, force: true }) } }
}

/** Broker-clock seconds of a wall-clock minute on the broker's side, written as if UTC (SIM-K1). */
export const brokerUnix = (iso: string): number => Date.parse(`${iso}Z`) / 1000
