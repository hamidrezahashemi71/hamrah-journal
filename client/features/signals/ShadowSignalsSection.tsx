import { useId, useState, type ReactNode } from 'react'

import type { SignalsRangeView } from '../../../shared/schemas/signal.ts'
import type { CsvAnswer } from '../../../shared/schemas/stats.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useResource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { readSignalRange, saveShadowCsv } from './api.ts'
import { SIGNALS_WORDS } from './locale/index.ts'
import { daySummary, summaryText } from './rows.ts'
import { ShadowSignalsTable } from './ShadowSignalsTable.tsx'
import styles from './Signals.module.css'

/** What the CSV's press said: written (and where), no folder chosen, or refused with the exporter's sentence. */
export type CsvSaid = { readonly ok: true; readonly folder: string } | { readonly ok: false; readonly picked: boolean; readonly error?: string }

export const csvSaidOf = (answer: CsvAnswer): CsvSaid =>
  answer.ok ? { ok: true, folder: answer.folder } : answer.picked ? { ok: false, picked: true, error: answer.error } : { ok: false, picked: false }

/**
 * **«آمار» → «سیگنال‌های سایه»** (SIG-HIST-1 item 4, D-1076): the page's own day range of shadow signals — by broker day,
 * the rule's — the range's one line (the day's list's own summary) and **one CSV of the same rows**. Beside the page's
 * exports, outside its report (which draws nothing without a trade): a journal with signals and no trade still has it.
 * **Absent when the range holds no signal**, so a raw core's «آمار» is as it was (C17). The result of the press is a line
 * that stays (D-818), never a toast. Under the line, the table (`ShadowSignalsTable`, D-1078).
 */
export function ShadowSignalsSection({ accountId, from, to }: { accountId: string; from: string; to: string }) {
  const range = useResource((abort) => readSignalRange(accountId, from, to, abort), [accountId, from, to], { refetch: 'on-day-change' })
  const [busy, setBusy] = useState(false)
  const [said, setSaid] = useState<CsvSaid | null>(null)
  const save = async (): Promise<void> => {
    setBusy(true)
    setSaid(null)
    try {
      setSaid(csvSaidOf(await saveShadowCsv(accountId, from, to)))
    } catch (cause: unknown) {
      setSaid({ ok: false, picked: true, error: cause instanceof Error ? cause.message : '' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <ShadowSignalsView view={range.data} error={range.error} busy={busy} said={said} onSave={() => { void save() }}>
      <ShadowSignalsTable accountId={accountId} from={from} to={to} />
    </ShadowSignalsView>
  )
}

/** The section drawn from what it read and what its press said — what `shadow-section.test.ts` renders. */
export function ShadowSignalsView({ view, error, busy, said, onSave, children }: {
  view: SignalsRangeView | null
  error: string | null
  busy: boolean
  said: CsvSaid | null
  onSave: () => void
  children?: ReactNode
}) {
  const words = useWords(SIGNALS_WORDS)
  const heading = useId()
  if (error !== null) return <p className={styles.error} role="alert" data-shadow-signals-failure>{words.stats.failed(error)}</p>
  if (view === null || view.signals.length === 0) return null
  return (
    <section className={styles.section} aria-labelledby={heading} data-stats-section="shadow-signals">
      <h2 id={heading} className={styles.heading}>{words.stats.title}</h2>
      <p className={styles.summary} data-shadow-signals-summary>{summaryText(words.summary, daySummary(view.signals, view.history))}</p>
      {children}
      <div>
        <Button variant="ghost" size="sm" disabled={busy} data-shadow-csv onClick={onSave}>{words.stats.csv}</Button>
      </div>
      {said !== null && (
        <p className={said.ok ? styles.summary : styles.error} role="status" data-shadow-csv-answer={said.ok ? 'written' : 'not-written'}>
          {said.ok ? <>{words.stats.csvDone} <bdi dir="ltr">{said.folder}</bdi></> : said.picked ? words.stats.csvRefused(said.error ?? '') : words.stats.csvNone}
        </p>
      )}
    </section>
  )
}
