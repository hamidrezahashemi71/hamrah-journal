import { useState } from 'react'

import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { Signal, SignalsDayView } from '../../../shared/schemas/signal.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { Button, useToast } from '../../design/index.ts'
import { usePlanFromCard } from '../live-trade/index.ts'
import { readBuildInputs } from '../plan-build/index.ts'
import { SideBox } from '../side-column/SideBox.tsx'
import { SIGNALS_WORDS } from './locale/index.ts'
import { newestFirst, readSignalsOpen, signalRowView, writeSignalsOpen } from './rows.ts'
import { signalSeed } from './signalSeed.ts'
import styles from './Signals.module.css'

/**
 * **«سیگنال‌های امروز (سایه)» — what the SP2L detector found today, kept and never alerted** (SIG-A, D-856): the fourth
 * box of the side column, folded by default, today only — no colour that calls, no sound (DS S5). The day reads its view
 * (`useSignals`, held by `DaySideColumn` at every width) and re-reads it when the pass keeps a signal, with no reload (S4).
 *
 * **Newest first, and one press per row** (UX-11 item 29, D-1052): «ساخت پلن» opens the ordinary plan form filled from
 * the signal (`signalSeed`) — the page's one seeded-plan path (`usePlanFromCard`), as «ساخت پلن» on a scenario or a prep
 * level; nothing is written until he saves. The plan keeps the signal (`signal_plans`); the row then reads «پلن ساخته شد»
 * and offers no second. The signal stays a shadow: never sent, never changed (D-388).
 */
export function SignalsBox({ view, accountId, instruments }: { view: SignalsDayView | null; accountId: string; instruments: readonly Instrument[] }) {
  const words = useWords(SIGNALS_WORDS)
  const say = useToast()
  const onPlan = usePlanFromCard()
  const [open, setOpen] = useState(() => readSignalsOpen(() => window.localStorage))
  const [reading, setReading] = useState<string | null>(null)
  const toggle = (next: boolean): void => { writeSignalsOpen(() => window.localStorage, next); setOpen(next) }
  const count = view?.signals.length ?? 0

  async function press(signal: Signal): Promise<void> {
    if (onPlan === undefined) return
    setReading(signal.id)
    try {
      const inputs = await readBuildInputs(accountId)
      const row = signalRowView(signal)
      onPlan(signalSeed(signal, { ...inputs, instruments }, words.plan.from(row.time, row.brokerTime, words.plan.structure[signal.context_in_force])))
    } catch {
      say({ key: 'signal-plan', tone: 'error', text: words.plan.failed })
    } finally {
      setReading(null)
    }
  }

  return (
    <SideBox marker="data-signals-box" title={words.title} closeLabel={words.close} railLabel={words.rail} open={open} onToggle={toggle}
      railCount={count > 0 ? <span className="tabular">{count}</span> : null}
      railIcon={<Icon name="trend" size="glyph" />}>
      <SignalList view={view} {...(onPlan === undefined ? {} : { plan: { reading, press: (signal: Signal) => { void press(signal) } } })} />
    </SideBox>
  )
}

/** A row's press: which row is reading, and what a press does — absent where no plan can be opened. */
export interface SignalPlanPress {
  readonly reading: string | null
  readonly press: (signal: Signal) => void
}

/** The box's body, drawn from the day's view alone — what `signals.test.ts` renders. */
export function SignalList({ view, plan }: { view: SignalsDayView | null; plan?: SignalPlanPress }) {
  const words = useWords(SIGNALS_WORDS)
  if (view === null) return null
  const planned = new Set(view.plans.map((link) => link.signal_id))
  return (
    <div className={styles.body} data-signals-list>
      {view.reading === 'OLD_CONNECTOR' && <p className={styles.note} data-signals-old-connector>{words.oldConnector}</p>}
      {view.signals.length === 0 && <p className={styles.note} data-signals-empty>{words.empty}</p>}
      <ol className={styles.list}>
        {newestFirst(view.signals).map((signal) => ({ signal, row: signalRowView(signal) })).map(({ signal, row }) => (
          <li key={row.id} className={styles.row} title={words.brokerTime(row.brokerTime)} data-signal-side={row.side}>
            <span className="tabular" dir="ltr">{row.time}</span>
            <span>{words.side[row.side]}</span>
            <bdi className="tabular" dir="ltr">{words.levels(row.e1, row.sl, row.tp)}</bdi>
            <span className={styles.quiet}>{words.context[row.context]}</span>
            {row.news === 'BLOCKED' && <span className={styles.quiet} data-signal-news="BLOCKED">{words.news}</span>}
            {row.news === 'UNKNOWN' && <span className={styles.quiet} data-signal-news="UNKNOWN">{words.newsUnknown}</span>}
            {planned.has(row.id) ? (
              <span className={styles.quiet} data-signal-planned>{words.plan.made}</span>
            ) : plan !== undefined && (
              <Button variant="ghost" size="sm" disabled={plan.reading !== null} onClick={() => { plan.press(signal) }} data-signal-plan>
                {plan.reading === row.id ? words.plan.reading : words.plan.make}
              </Button>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
