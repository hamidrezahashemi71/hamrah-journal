import { useState } from 'react'

import type { SignalsDayView } from '../../../shared/schemas/signal.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { SideBox } from '../side-column/SideBox.tsx'
import { SIGNALS_WORDS } from './locale/index.ts'
import { readSignalsOpen, signalRowView, writeSignalsOpen } from './rows.ts'
import styles from './Signals.module.css'

/**
 * **«سیگنال‌های امروز (سایه)» — what the SP2L detector found today, kept and never alerted** (SIG-A, D-856): the fourth
 * box of the side column, folded by default, today only. A record for SIG-C to reconcile — no colour that calls, no
 * sound, nothing to press (SHADOW: the owner's inputs of 2026-10-31; DS S5). The day reads its view (`useSignals`, held
 * by `DaySideColumn` at every width) and re-reads it when the pass keeps a signal, with no reload (S4).
 */
export function SignalsBox({ view }: { view: SignalsDayView | null }) {
  const words = useWords(SIGNALS_WORDS)
  const [open, setOpen] = useState(() => readSignalsOpen(() => window.localStorage))
  const toggle = (next: boolean): void => { writeSignalsOpen(() => window.localStorage, next); setOpen(next) }
  const count = view?.signals.length ?? 0
  return (
    <SideBox marker="data-signals-box" title={words.title} closeLabel={words.close} railLabel={words.rail} open={open} onToggle={toggle}
      railCount={count > 0 ? <span className="tabular">{count}</span> : null}
      railIcon={<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 17l5-5 4 4 8-9" /></svg>}>
      <SignalList view={view} />
    </SideBox>
  )
}

/** The box's body, drawn from the day's view alone — what `SignalsBox.test.ts` renders. */
export function SignalList({ view }: { view: SignalsDayView | null }) {
  const words = useWords(SIGNALS_WORDS)
  if (view === null) return null
  return (
    <div className={styles.body} data-signals-list>
      {view.reading === 'OLD_CONNECTOR' && <p className={styles.note} data-signals-old-connector>{words.oldConnector}</p>}
      {view.signals.length === 0 && <p className={styles.note} data-signals-empty>{words.empty}</p>}
      <ol className={styles.list}>
        {view.signals.map(signalRowView).map((row) => (
          <li key={row.id} className={styles.row} title={words.brokerTime(row.brokerTime)} data-signal-side={row.side}>
            <span className="tabular" dir="ltr">{row.time}</span>
            <span>{words.side[row.side]}</span>
            <bdi className="tabular" dir="ltr">{words.levels(row.e1, row.sl, row.tp)}</bdi>
            <span className={styles.quiet}>{words.context[row.context]}</span>
            {row.news === 'BLOCKED' && <span className={styles.quiet} data-signal-news="BLOCKED">{words.news}</span>}
            {row.news === 'UNKNOWN' && <span className={styles.quiet} data-signal-news="UNKNOWN">{words.newsUnknown}</span>}
          </li>
        ))}
      </ol>
    </div>
  )
}
