import { readFileSync } from 'node:fs'

import { brokerStampIso } from '../../../shared/broker-clock.ts'
import { brokerDayOfUnix } from '../../../shared/broker-day.ts'
import { shadowOutcomes, type ShadowResult } from '../../../shared/edge-health/shadow.ts'
import type { HitWalk } from '../../../shared/edge-health/walk.ts'
import { formatMinor } from '../../../shared/money.ts'
import { formatScaled } from '../../../shared/price.ts'
import type { InstrumentSpec } from '../../../shared/risk.ts'
import type { Direction } from '../../../shared/schemas/primitives.ts'
import type { Signal } from '../../../shared/schemas/signal.ts'
import { M1_SECONDS, trueRangeSum } from '../../../shared/sp2l/bars.ts'
import { detectSp2l } from '../../../shared/sp2l/detect.ts'
import { diffHits, microOf, type HitMismatch, type ReferenceHit } from '../../../shared/sp2l/diff.ts'
import { nearestDiv, SP2L_RULES } from '../../../shared/sp2l/params.ts'
import type { Db } from '../../db/connection.ts'
import { getContextProposal } from '../../repository/context-proposals.ts'
import type { BarFiles } from './bars-csv.ts'

/**
 * **`research:sigc diff` and `shadow` — his live `signals` against the reference and the backtest** (SIG-C-SHADOW items 1–2,
 * D-953). The journal is opened READ-ONLY by the caller; nothing here writes a row. Causes are printed as EVIDENCE beside
 * each mismatch (was there a 09:30 proposal that day, does the stored ATR equal the exported bars'), never decided by code.
 */
const stamp = (time: number): string => brokerStampIso(time).replace('T', ' ')

/** `reference_hits.py`'s output: `signal_t,side,e1,sl`, floats as Python wrote them. */
export function readReferenceHits(path: string): ReferenceHit[] {
  const [, ...lines] = readFileSync(path, 'utf8').split(/\r?\n/).filter((line) => line.trim() !== '')
  return lines.map((line) => {
    const [signal = '', side = '', e1 = '', sl = ''] = line.split(',')
    const [date = '', time = ''] = signal.split(' ')
    const [year = 0, month = 0, day = 0] = date.split('-').map(Number)
    const [hours = 0, minutes = 0] = time.split(':').map(Number)
    return { signal_time: Date.UTC(year, month - 1, day, hours, minutes) / 1000, side: side as Direction, e1_micro: microOf(e1), sl_micro: microOf(sl) }
  })
}

export interface DiffArgs {
  readonly db: Db
  readonly accountId: string
  readonly signals: readonly Signal[]
  readonly reference: readonly ReferenceHit[]
  readonly files: BarFiles
  readonly scale: number
  readonly say: (line: string) => void
}

export function diffSignals({ db, accountId, signals, reference, files, scale, say }: DiffArgs): readonly HitMismatch[] {
  const days = [...new Set([...signals.map((one) => one.broker_day), ...reference.map((one) => brokerDayOfUnix(one.signal_time))])].sort()
  const inDays = (time: number): boolean => days.includes(brokerDayOfUnix(time))
  const ours = detectSp2l(files.bars, (files.bars.at(-1)?.time ?? 0) + M1_SECONDS).filter((hit) => inDays(hit.signal_time))
  say(`A. the journal's detector on the EXPORTED bars vs Python on the same bars: ${String(diffHits(ours, reference, scale).length)} mismatch(es)`)
  for (const one of diffHits(ours, reference, scale)) say(`   ${line(one, scale)}`)

  const mismatches = diffHits(signals, reference, scale)
  say(`B. his live signals vs Python on the exported bars: ${String(mismatches.length)} mismatch(es)`)
  say('   day         live  python  matched  09:30 proposal')
  for (const day of days) {
    const live = signals.filter((one) => one.broker_day === day).length
    const python = reference.filter((one) => brokerDayOfUnix(one.signal_time) === day).length
    const unmatched = mismatches.filter((one) => brokerDayOfUnix(timeOf(one)) === day && one.what !== 'ONLY_REFERENCE').length
    const proposal = getContextProposal(db, accountId, day)
    say(`   ${day}  ${pad(live, 4)}  ${pad(python, 6)}  ${pad(live - unmatched, 7)}  ${proposal === null ? 'NONE — the pass did not run that day' : `${proposal.label} at ${proposal.computed_at}`}`)
  }
  for (const one of mismatches) say(`   ${line(one, scale)}`)

  const rowOf = new Map(files.bars.map((bar, row) => [bar.time, row]))
  const atrSame = signals.filter((signal) => {
    const row = rowOf.get(signal.signal_time)
    const sum = row === undefined ? null : trueRangeSum(files.bars, row, SP2L_RULES.atrBars)
    return sum !== null && nearestDiv(sum, SP2L_RULES.atrBars, false) === signal.atr_scaled
  }).length
  say(`C. stored ATR(14) equals the exported bars' on ${String(atrSame)} of ${String(signals.length)} live signals`)
  return mismatches
}

const timeOf = (one: HitMismatch): number => (one.what === 'ONLY_REFERENCE' ? one.reference.signal_time : one.journal.signal_time)
const pad = (value: number, width: number): string => String(value).padStart(width)

function line(one: HitMismatch, scale: number): string {
  const micro = (value: number): string => formatScaled(value, 1_000_000)
  const price = (value: number): string => formatScaled(value, scale)
  if (one.what === 'ONLY_JOURNAL') return `ONLY_JOURNAL    ${stamp(one.journal.signal_time)} ${one.journal.side} E1 ${price(one.journal.e1_scaled)} SL ${price(one.journal.sl_scaled)}`
  if (one.what === 'ONLY_REFERENCE') return `ONLY_REFERENCE  ${stamp(one.reference.signal_time)} ${one.reference.side} E1 ${micro(one.reference.e1_micro)} SL ${micro(one.reference.sl_micro)}`
  return `${one.what.padEnd(15)} ${stamp(one.journal.signal_time)} ${one.journal.side} E1 ${price(one.journal.e1_scaled)}/${micro(one.reference.e1_micro)} SL ${price(one.journal.sl_scaled)}/${micro(one.reference.sl_micro)}`
}

export interface ShadowArgs {
  readonly signals: readonly Signal[]
  readonly files: BarFiles
  readonly instrument: InstrumentSpec
  readonly sensitivity?: HitWalk
  readonly say: (line: string) => void
}

export function printShadow({ signals, files, instrument, sensitivity, say }: ShadowArgs): void {
  const input = { bars: files.bars, instrument }
  const base = shadowOutcomes(input, signals)
  const alt = sensitivity === undefined ? null : new Map(shadowOutcomes({ ...input, walk: sensitivity }, signals).results.map((one) => [one.signal_id, one]))
  const price = (value: number | null): string => (value === null ? '-' : formatScaled(value, instrument.price_scale))
  const money = (one: ShadowResult | undefined): string => (one === undefined ? '-' : `${one.outcome} $${formatMinor(one.net_minor)} ${formatScaled(one.r_hundredths, 100)}R`)
  say('signal_t             side   ctx    rule      outcome  fill      exit      lots  net $     R      | market-at-next-close')
  for (const one of base.results) {
    const signal = signals.find((s) => s.id === one.signal_id) as Signal
    say([
      stamp(signal.signal_time), signal.side.padEnd(6), signal.context_in_force.padEnd(6), one.day_rule.padEnd(9), one.outcome.padEnd(8),
      price(one.fill_scaled).padEnd(9), price(one.exit_scaled).padEnd(9), formatScaled(one.lots_hundredths, 100).padEnd(5),
      formatMinor(one.net_minor).padStart(9), formatScaled(one.r_hundredths, 100).padStart(6), alt === null ? '' : `| ${money(alt.get(one.signal_id))}`,
    ].join(' '))
  }
  for (const one of base.withheld) say(`withheld ${one.signal_id}: ${one.reason}`)
  const total = (rows: readonly ShadowResult[]): string => `n ${String(rows.length)}  $${formatMinor(rows.reduce((sum, row) => sum + row.net_minor, 0))}  ${formatScaled(rows.reduce((sum, row) => sum + row.r_hundredths, 0), 100)}R`
  say(`every signal walked alone: ${total(base.results)}`)
  say(`TAKEN by the day rules:    ${total(base.results.filter((one) => one.day_rule === 'TAKEN'))}`)
  if (alt !== null) {
    const altRows = [...alt.values()]
    say(`sensitivity, every signal: ${total(altRows)}   TAKEN: ${total(altRows.filter((one) => one.day_rule === 'TAKEN'))}`)
  }
}
