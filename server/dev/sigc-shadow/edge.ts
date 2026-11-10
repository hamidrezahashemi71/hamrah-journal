import { writeFileSync } from 'node:fs'

import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { dayDirections, runEdge, type EdgeRun } from '../../../shared/edge-health/run.ts'
import type { HitWalk } from '../../../shared/edge-health/walk.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { InstrumentSpec } from '../../../shared/risk.ts'
import type { BarFiles } from './bars-csv.ts'

/**
 * **`research:sigc edge` — the weekly run's own code over any bars** (SIG-C-SHADOW item 3, D-953): `runEdge`, unchanged, so
 * a figure here is the journal's figure on those bars. Writes the trades (whole numbers: prices at the file's scale, money
 * in minor units, R in hundredths — the compare script reads them exactly) and the 09:30 direction of every day.
 */
export interface EdgeArgs {
  readonly files: BarFiles
  readonly instrument: InstrumentSpec
  /** Ignore the files' spreads and charge the candidate's 0.30 (`/bars` carries none). */
  readonly flatSpread: boolean
  readonly walk?: HitWalk
  readonly out: string
  readonly say: (line: string) => void
}

const stamp = (time: number | null): string => (time === null ? '' : brokerStampIso(time).replace('T', ' '))

export function edge({ files, instrument, flatSpread, walk, out, say }: EdgeArgs): EdgeRun {
  const run = runEdge({ bars: files.bars, instrument, ...(flatSpread || files.spreadAt === undefined ? {} : { spreadAt: files.spreadAt }), ...(walk === undefined ? {} : { walk }) })
  const price = (scaled: number): string => formatScaled(scaled, instrument.price_scale)
  const header = 'day,side,signal_t,fill_t,exit_t,e1,sl,tp,entry,lots_hundredths,leg2_t,lots2_hundredths,outcome,exit_px,net_minor,r_hundredths,day_open_minor'
  const lines = run.trades.map((trade) => [
    trade.day, trade.side, stamp(trade.signal_time), stamp(trade.fill_time), stamp(trade.exit_time), price(trade.e1_scaled), price(trade.sl_scaled),
    price(trade.tp_scaled), price(trade.entry_scaled), trade.lots_hundredths, stamp(trade.leg2_time), trade.lots2_hundredths, trade.outcome,
    price(trade.exit_scaled), trade.net_minor, trade.r_hundredths, trade.day_open_minor,
  ].join(','))
  writeFileSync(`${out}_trades.csv`, [header, ...lines, ''].join('\n'))
  const days = [...dayDirections(files.bars)].map(([day, direction]) => `${day},${direction === 'LONG' ? 'UP' : direction === 'SHORT' ? 'DOWN' : 'TR'}`)
  writeFileSync(`${out}_days.csv`, ['day,ctx', ...days, ''].join('\n'))

  const first = files.bars[0]
  const last = files.bars.at(-1)
  say(`bars ${String(files.bars.length)}  ${stamp(first?.time ?? null)} .. ${stamp(last?.time ?? null)}  costs: ${flatSpread || files.spreadAt === undefined ? 'flat 0.30' : 'per-bar spread'}${walk === undefined ? '' : '  WALK: sensitivity'}`)
  say(`days ${String(run.days)}  trend ${String(run.trend_days)}  trades ${String(run.trades.length)}  ΣR ${formatScaled(run.sum_r_hundredths, 100)}  net $${formatMinor(run.net_minor)}  end $${formatMinor(run.end_balance_minor)}  max DD ${formatScaled(run.max_dd_bp, 100)} % ($${formatMinor(run.max_dd_minor)})`)
  say(`→ ${out}_trades.csv, ${out}_days.csv`)
  return run
}
