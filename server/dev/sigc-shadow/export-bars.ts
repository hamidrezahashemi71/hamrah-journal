import { brokerDayOfUnix, brokerMidnight, DAY_SECONDS } from '../../../shared/broker-day.ts'
import { M1_SECONDS, settledOnly, type OhlcBar } from '../../../shared/sp2l/bars.ts'
import { readWindow } from '../../signals/read.ts'
import type { OhlcBarsSource } from '../../terminal/bars-source.ts'
import { writeBarsCsv } from './bars-csv.ts'

/**
 * **`research:sigc bars` — MetaTrader's own M1 history, to a CSV** (SIG-C-SHADOW, D-953; the owner's plan-mode ruling Q2 of
 * 2026-11-10: the session reads it). The very read the weekly pass makes (`readHistory`): `GET /bars?ohlc=1` through the
 * journal's `readWindow`, seven days at a time, **one request at a time, GET only** — nothing stopped, restarted or signalled
 * (CLAUDE.md rule 18). Any refused answer stops the export whole: a history with a hole in it is not written. The last bar
 * read is dropped (`settledOnly`): it may still be forming.
 */
export interface ExportBars {
  readonly source: OhlcBarsSource
  readonly symbol: string
  readonly scale: number
  readonly from: string
  readonly to: string
  readonly out: string
  readonly say: (line: string) => void
}

export const CHUNK_SECONDS = 7 * DAY_SECONDS

export async function exportBars({ source, symbol, scale, from, to, out, say }: ExportBars): Promise<number> {
  const end = brokerMidnight(to) + DAY_SECONDS - M1_SECONDS
  const byTime = new Map<number, OhlcBar>()
  for (let start = brokerMidnight(from); start <= end; start += CHUNK_SECONDS) {
    const stop = Math.min(start + CHUNK_SECONDS - M1_SECONDS, end)
    const answer = await readWindow(source, symbol, scale, start, stop)
    if (!answer.ok) throw new Error(`the connector refused ${brokerDayOfUnix(start)} … ${brokerDayOfUnix(stop)}: ${answer.reading}${answer.misScaled === true ? ' (another price scale)' : ''}`)
    for (const bar of answer.bars) byTime.set(bar.time, bar)
    say(`  ${brokerDayOfUnix(start)} … ${brokerDayOfUnix(stop)}: ${String(answer.bars.length)} bars`)
  }
  const bars = settledOnly([...byTime.values()].sort((a, b) => a.time - b.time))
  writeBarsCsv(out, bars, scale)
  const days = new Set(bars.map((bar) => brokerDayOfUnix(bar.time)))
  say(`${String(bars.length)} bars, ${String(days.size)} broker days, ${bars[0] === undefined ? '-' : brokerDayOfUnix(bars[0].time)} … ${bars.at(-1) === undefined ? '-' : brokerDayOfUnix((bars.at(-1) as OhlcBar).time)} → ${out}`)
  return bars.length
}
