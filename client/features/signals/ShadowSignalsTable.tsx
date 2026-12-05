import { useId, useState } from 'react'

import type { Direction } from '../../../shared/schemas/primitives.ts'
import type { SignalHistoryRow } from '../../../shared/schemas/signal-history.ts'
import type { SignalStructure, SignalTable, SignalTableFilters, SignalTableGroup } from '../../../shared/schemas/signal-table.ts'
import { EXPECTANCY_MIN_N } from '../../../shared/schemas/stats-expectancy.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { ChipGroup, Field, Money, Select } from '../../design/index.ts'
import { useBalanceVeil, Veiled } from '../day-rules/index.ts'
import { readSignalTable } from './api.ts'
import { SIGNALS_WORDS } from './locale/index.ts'
import { signedR } from './rows.ts'
import styles from './Signals.module.css'

type Action = SignalHistoryRow['action']
const STRUCTURES: readonly SignalStructure[] = ['WITH', 'RANGE', 'NONE']
const ACTIONS: readonly Action[] = ['TAKEN', 'SENT_UNFILLED', 'PLAN_MADE', 'LET_PASS', 'UNKNOWN']
const OUTCOMES = ['TARGET', 'STOP', 'BE', 'TIME', 'UNFILLED'] as const

/**
 * **«آمار» → «سیگنال‌های سایه»'s table** (SIG-HIST-1 item 4, D-1078 — scope-warden's cut form: one grouping, by
 * structure, and a total): the walks' outcomes, **not taken | taken** side by side with each side's n and its
 * hypothetical expectancy per filled walk — «آمار»'s own figure, money then R, its 95 % interval, marked under the page's
 * `EXPECTANCY_MIN_N` — and, apart and in no figure, what the rule would not have taken (his Q2), what is not judged, and
 * whether he took it where that is not known. Filters: side, structure, his clock's hour, what he did; the page's range.
 * Behind the balance's veil the money is «••••» and the R stays — as every figure of «آمار» (STATS-HIDE-1, D-1150).
 */
export function ShadowSignalsTable({ accountId, from, to }: { accountId: string; from: string; to: string }) {
  const [filters, setFilters] = useState<SignalTableFilters>({})
  const { side, structure, hour, action } = filters
  const table = useResource((abort) => readSignalTable(accountId, from, to, filters, abort), [accountId, from, to, side ?? null, structure ?? null, hour ?? null, action ?? null], { refetch: 'on-day-change' })
  return <ShadowSignalsTableView table={table.data} accountId={accountId} filters={filters} onFilters={setFilters} />
}

/**
 * The table drawn from one answer and the filters it was asked with — what `shadow-table.test.ts` renders. Its money
 * behind the veil of `accountId`'s balance, as «آمار»'s every figure (`veiled()`, the balance itself; STATS-HIDE-1).
 */
export function ShadowSignalsTableView({ table, accountId, filters, onFilters }: {
  table: SignalTable | null
  accountId: string
  filters: SignalTableFilters
  onFilters: (next: SignalTableFilters) => void
}) {
  const veiled = useBalanceVeil(accountId).veiled()
  const words = useWords(SIGNALS_WORDS)
  const t = words.table
  const caption = useId()
  const set = <K extends keyof SignalTableFilters>(key: K, value: SignalTableFilters[K] | null): void => {
    const next = { ...filters }
    if (value === null || value === undefined) delete next[key]
    else next[key] = value
    onFilters(next)
  }
  return (
    <div className={styles.table} data-shadow-table>
      <div className={styles.filters}>
        <ChipGroup<Direction> name="shadow-side" label={t.side} value={filters.side ?? null} onChange={(value) => { set('side', value) }}
          chips={[{ value: 'LONG', label: words.side.LONG }, { value: 'SHORT', label: words.side.SHORT }]} />
        <ChipGroup<SignalStructure> name="shadow-structure" label={t.structure} value={filters.structure ?? null} onChange={(value) => { set('structure', value) }}
          chips={STRUCTURES.map((value) => ({ value, label: words.context[value] }))} />
        <ChipGroup<Action> name="shadow-action" label={t.action} value={filters.action ?? null} onChange={(value) => { set('action', value) }}
          chips={ACTIONS.map((value) => ({ value, label: words.action[value] }))} />
        <Field label={t.hour}>{({ id }) => (
          <Select id={id} value={filters.hour === undefined ? '' : String(filters.hour)} data-shadow-hour
            onChange={(event) => { set('hour', event.target.value === '' ? null : Number(event.target.value)) }}>
            <option value="">{t.allHours}</option>
            {(table?.hours ?? []).map((one) => <option key={one} value={String(one)}>{t.hourOf(String(one).padStart(2, '0'))}</option>)}
          </Select>
        )}</Field>
      </div>
      {table !== null && table.groups.length === 0 && <p className={styles.note} data-shadow-table-empty>{t.empty}</p>}
      {table !== null && table.groups.length > 0 && (
        <div className={styles.scroll} role="region" aria-labelledby={caption} tabIndex={0}>
          <table className={styles.grid}>
            <caption id={caption} className={styles.caption}>{t.caption}</caption>
            <thead>
              <tr>
                <th scope="col">{t.head.structure}</th>
                <th scope="col">{t.head.signals}</th>
                {OUTCOMES.map((outcome) => <th key={outcome} scope="col">{t.head[outcome]}</th>)}
                <th scope="col">{t.head.notTaken}</th>
                <th scope="col">{t.head.taken}</th>
                <th scope="col">{t.head.ruleWouldNot}</th>
                <th scope="col">{t.head.notJudged}</th>
              </tr>
            </thead>
            <tbody>
              {table.groups.map((group) => (
                <tr key={group.key} data-shadow-group={group.key}>
                  <th scope="row">{group.key === 'ALL' ? t.total : words.context[group.key]}</th>
                  <td className="tabular">{group.signals}</td>
                  {OUTCOMES.map((outcome) => <td key={outcome} className="tabular" data-cell={outcome}>{group.counts[outcome]}</td>)}
                  <SideCell side={group.not_taken} currency={table.currency} veiled={veiled} cell="not-taken" />
                  <SideCell side={group.taken} currency={table.currency} veiled={veiled} cell="taken" />
                  <td className="tabular" data-cell="rule-would-not">{group.rule_would_not}</td>
                  <td className="tabular" data-cell="not-judged">
                    {group.not_judged}
                    {group.action_unknown > 0 && <span className={styles.quiet}> {t.unknownN(String(group.action_unknown))}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** One side: its n, then the mean per filled walk — money first, its R, the interval, «small sample» under the page's n. */
function SideCell({ side, currency, veiled, cell }: { side: SignalTableGroup['taken']; currency: string; veiled: boolean; cell: string }) {
  const t = useWords(SIGNALS_WORDS).table
  const e = side.expectancy
  return (
    <td data-cell={cell}>
      <span className="tabular">{t.sideN(String(side.n))}</span>
      {e !== null && (
        <>
          {' '}<Veiled veiled={veiled}><Money minor={Math.abs(e.net_minor)} tone={e.net_minor > 0 ? 'profit' : e.net_minor < 0 ? 'loss' : 'plain'} currency={currency} signed={e.net_minor !== 0} /></Veiled>
          {e.r_hundredths !== null && <> <bdi className="tabular" dir="ltr">{signedR(e.r_hundredths)}</bdi></>}
          {e.r_low_hundredths !== null && e.r_high_hundredths !== null && (
            <span className={styles.quiet}> <bdi className="tabular" dir="ltr">{t.interval(signedR(e.r_low_hundredths), signedR(e.r_high_hundredths))}</bdi></span>
          )}
          {e.n < EXPECTANCY_MIN_N && <span className={styles.quiet} data-small-sample> {t.small}</span>}
        </>
      )}
    </td>
  )
}
