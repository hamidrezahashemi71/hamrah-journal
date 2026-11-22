import type { SignalHistoryRow } from '../../shared/schemas/signal-history.ts'
import type { SignalStructure, SignalTableFilters, SignalTableGroup } from '../../shared/schemas/signal-table.ts'
import type { Signal } from '../../shared/schemas/signal.ts'
import { localDateTime } from '../../shared/time.ts'
import { expectancyOf } from '../domain/stats/expectancy.ts'

/**
 * **The range's shadow signals by structure, with taken beside not taken** (SIG-HIST-1 item 4, D-1078). Pure — the local
 * hour is his machine's clock through `localDateTime`, never a fixed offset. The expectancy is «آمار»'s own
 * (`expectancyOf`), over each side's **filled walks** — a figure per trade, as the page's: an unfilled limit is in the
 * counts, never a 0 in a mean; a signal not judged, or whose action is not known, is counted apart and in no figure.
 *
 * R5: the walks are at one size (1 % of a fixed 10 000.00), so R is net ÷ 100.00 and the money beside it says the same.
 */
export interface TableRow {
  readonly signal: Signal
  readonly line: SignalHistoryRow
}

const STRUCTURES: readonly SignalStructure[] = ['WITH', 'RANGE', 'NONE']
const NOT_TAKEN = new Set<SignalHistoryRow['action']>(['LET_PASS', 'PLAN_MADE', 'SENT_UNFILLED'])

export const structureOf = (signal: Pick<Signal, 'context_in_force'>): SignalStructure =>
  signal.context_in_force === 'UP' || signal.context_in_force === 'DOWN' ? 'WITH' : signal.context_in_force

/** His clock's hour of the signal's minute. */
export const localHourOf = (signal: Pick<Signal, 'signal_time' | 'broker_offset_minutes'>): number =>
  Number(localDateTime(new Date((signal.signal_time - signal.broker_offset_minutes * 60) * 1000).toISOString()).slice(11, 13))

export function shadowTableOf(rows: readonly TableRow[], filters: SignalTableFilters): { readonly groups: SignalTableGroup[]; readonly hours: number[] } {
  const hours = [...new Set(rows.map((row) => localHourOf(row.signal)))].sort((a, b) => a - b)
  const kept = rows.filter(({ signal, line }) => (filters.side === undefined || signal.side === filters.side)
    && (filters.structure === undefined || structureOf(signal) === filters.structure)
    && (filters.hour === undefined || localHourOf(signal) === filters.hour)
    && (filters.action === undefined || line.action === filters.action))
  const groups = STRUCTURES.flatMap((key) => {
    const its = kept.filter((row) => structureOf(row.signal) === key)
    return its.length === 0 ? [] : [groupOf(key, its)]
  })
  return { groups: kept.length === 0 ? [] : [...groups, groupOf('ALL', kept)], hours }
}

function groupOf(key: SignalTableGroup['key'], rows: readonly TableRow[]): SignalTableGroup {
  const counts = { TARGET: 0, STOP: 0, BE: 0, TIME: 0, UNFILLED: 0 }
  let notJudged = 0
  let ruleWouldNot = 0
  for (const { line } of rows) {
    if (line.verdict.state !== 'JUDGED') { notJudged += 1; continue }
    counts[line.verdict.outcome] += 1
    if (line.verdict.day_rule !== 'TAKEN') ruleWouldNot += 1
  }
  const side = (holds: (line: SignalHistoryRow) => boolean): SignalTableGroup['taken'] => {
    const its = rows.filter(({ line }) => holds(line))
    const figures = its.flatMap(({ line }) => (line.verdict.state === 'JUDGED' && line.verdict.outcome !== 'UNFILLED' ? [{ net_minor: line.verdict.net_minor, r_hundredths: line.verdict.r_hundredths }] : []))
    return { n: its.length, expectancy: expectancyOf(figures) }
  }
  return {
    key, signals: rows.length, counts, not_judged: notJudged, rule_would_not: ruleWouldNot,
    action_unknown: rows.filter(({ line }) => line.action === 'UNKNOWN').length,
    not_taken: side((line) => NOT_TAKEN.has(line.action)),
    taken: side((line) => line.action === 'TAKEN'),
  }
}
