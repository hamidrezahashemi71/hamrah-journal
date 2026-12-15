import { brokerStampIso } from '../broker-clock.ts'
import { formatScaled } from '../price.ts'
import type { ScanBar } from './bars.ts'

/** The header of `bars_<login>_<SYMBOL>.csv`. */
export const BARS_CSV_HEADER = 'time,open,high,low,close'

/** A broker time as the files write it: the broker's wall clock, `YYYY-MM-DD HH:MM:SS`, with no zone — none is claimed. */
export function brokerTimeText(time: number): string {
  return brokerStampIso(time).replace('T', ' ')
}

/**
 * **`bars_<login>_<SYMBOL>.csv`** (SCAN-1, D-1193; the plan's §4.3) — `research:sigc bars`' form: the header
 * `time,open,high,low,close`, `time` the broker's wall clock of the bar's opening minute, prices at the symbol's scale with
 * no grouping, LF line ends, a trailing newline, no BOM. Every closed bar of the window and nothing else: the minute now
 * forming is in the state file, never here. Pure: the writer's adapter puts the text on disk.
 */
export function barsCsv(bars: readonly ScanBar[], priceScale: number): string {
  const price = (scaled: number): string => formatScaled(scaled, priceScale)
  const lines = bars.map((bar) => [brokerTimeText(bar.time), price(bar.open), price(bar.high), price(bar.low), price(bar.close)].join(','))
  return [BARS_CSV_HEADER, ...lines, ''].join('\n')
}
