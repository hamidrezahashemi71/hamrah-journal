import { parseArgs } from 'node:util'

import type { InstrumentSpec } from '../../../shared/risk.ts'
import { localDay } from '../../../shared/time.ts'
import { dayWatchView, fullyWatchedDays } from '../../../shared/watch/view.ts'
import { daysBetween } from '../../domain/day-export/names.ts'
import { openDb } from '../../db/connection.ts'
import { getContextProposal } from '../../repository/context-proposals.ts'
import { firstWatchedDay, getDayWatch } from '../../repository/day-watch.ts'
import { getInstrument } from '../../repository/instruments.ts'
import { listSignalsOfDays } from '../../repository/signals.ts'
import { createOhlcBarsSource } from '../../terminal/bars-source.ts'
import { DEFAULT_CONNECTOR_URL } from '../../terminal/connector.ts'
import { readBarFiles } from './bars-csv.ts'
import { edge } from './edge.ts'
import { exportBars } from './export-bars.ts'
import { marketAtNextClose } from './fallback.ts'
import { diffSignals, printShadow, readReferenceHits } from './signals.ts'

/**
 * **`pnpm research:sigc <step>` — SIG-C-SHADOW's research, on the journal's own code** (D-953). Four steps, the ones that
 * need the journal's modules (scope-warden's cut); every one-off around them is a scratch script outside the repo.
 *
 *   bars    --from D --to D --scale 100 --out F [--symbol XAUUSD]        MetaTrader's M1 history → CSV (GET /bars, one at a time)
 *   edge    --bars F[,F] --scale S --out P [--from D --to D] [--flat-spread] [--sensitivity]   runEdge → P_trades.csv, P_days.csv
 *   diff    --db F --account ID --bars F --scale S --reference F --from D --to D [--symbol]     live signals vs reference_hits.py
 *   shadow  --db F --account ID --bars F --from D --to D [--symbol] [--sensitivity]             each live signal's shadow outcome
 *   watch   --db F --account ID --from D --to D [--symbol]                                      WATCH-1: the FULL days and their signals
 *
 * `watch` is SIG-C's exit criterion's count (WATCH-1, D-955): only the days the journal watched whole — `fullyWatchedDays`
 * on the same view the screen and day.md read. The ≥ 2 weeks / ≥ 20 signals judgement stays the owner's.
 *
 * The journal file is opened READ-ONLY; nothing under `data/` is ever written.
 */

const XAUUSD_CONTRACT = 10_000

async function main(argv: readonly string[]): Promise<number> {
  const [step, ...rest] = argv
  const { values: o } = parseArgs({
    args: [...rest],
    options: {
      from: { type: 'string' }, to: { type: 'string' }, scale: { type: 'string' }, out: { type: 'string' }, symbol: { type: 'string', default: 'XAUUSD' },
      bars: { type: 'string' }, db: { type: 'string' }, account: { type: 'string' }, reference: { type: 'string' },
      'flat-spread': { type: 'boolean', default: false }, sensitivity: { type: 'boolean', default: false },
    },
  })
  const say = (line: string): void => { console.log(line) }
  const need = (name: string, value: string | undefined): string => {
    if (value === undefined || value === '') throw new Error(`${step ?? '?'} needs --${name}`)
    return value
  }
  const scale = (): number => Number(need('scale', o.scale))
  const sensitivity = o.sensitivity ? { walk: marketAtNextClose } : {}

  if (step === 'bars') {
    const source = createOhlcBarsSource(process.env.HAMRAH_CONNECTOR_URL ?? DEFAULT_CONNECTOR_URL)
    await exportBars({ source, symbol: o.symbol, scale: scale(), from: need('from', o.from), to: need('to', o.to), out: need('out', o.out), say })
    return 0
  }
  if (step === 'edge') {
    const instrument: InstrumentSpec = { price_scale: scale(), value_per_unit_minor: XAUUSD_CONTRACT, lot_step: 1, min_lot: 1 }
    const files = readBarFiles(need('bars', o.bars).split(','), instrument.price_scale, o.from, o.to)
    edge({ files, instrument, flatSpread: o['flat-spread'], ...sensitivity, out: need('out', o.out), say })
    return 0
  }
  if (step === 'diff' || step === 'shadow') {
    const db = openDb(need('db', o.db), { readonly: true })
    try {
      const accountId = need('account', o.account)
      const instrument = getInstrument(db, accountId, o.symbol)
      if (instrument === null) throw new Error(`no ${o.symbol} instrument on that account`)
      const signals = listSignalsOfDays(db, accountId, o.symbol, need('from', o.from), need('to', o.to)).filter((one) => one.price_scale === instrument.price_scale)
      const files = readBarFiles(need('bars', o.bars).split(','), instrument.price_scale)
      if (step === 'diff') diffSignals({ db, accountId, signals, reference: readReferenceHits(need('reference', o.reference)), files, scale: instrument.price_scale, say })
      else printShadow({ signals, files, instrument, ...(o.sensitivity ? { sensitivity: marketAtNextClose } : {}), say })
    } finally {
      db.close()
    }
    return 0
  }
  if (step === 'watch') {
    const db = openDb(need('db', o.db), { readonly: true })
    try {
      const accountId = need('account', o.account)
      const days = daysBetween(need('from', o.from), need('to', o.to))
      if (days === null) throw new Error('watch needs --from on or before --to, at most a year apart')
      const firstDay = firstWatchedDay(db, accountId)
      const today = localDay(new Date()) // a research CLI's own clock: "today" only hides a NONE not yet over, never a FULL day
      const full = fullyWatchedDays(days.map((day) => ({ day, view: dayWatchView({ day, row: getDayWatch(db, accountId, day), proposal: getContextProposal(db, accountId, day) !== null, firstDay, today }) })))
      const signals = listSignalsOfDays(db, accountId, o.symbol, days[0] ?? '', days.at(-1) ?? '').filter((one) => full.includes(one.broker_day))
      say(`fully watched days: ${String(full.length)}${full.length === 0 ? '' : ` (${full[0] ?? ''} → ${full.at(-1) ?? ''})`} · ${o.symbol} signals on them: ${String(signals.length)}`)
    } finally {
      db.close()
    }
    return 0
  }
  console.error('usage: pnpm research:sigc <bars|edge|diff|shadow|watch> … (see server/dev/sigc-shadow/main.ts)')
  return 2
}

main(process.argv.slice(2)).then((code) => { process.exitCode = code }, (cause: unknown) => {
  console.error(cause instanceof Error ? cause.message : cause)
  process.exitCode = 1
})
