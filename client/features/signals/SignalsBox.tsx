import { useState, type ReactNode } from 'react'

import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { Signal, SignalsDayView } from '../../../shared/schemas/signal.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Icon } from '../../design/icons/index.ts'
import { useToast } from '../../design/index.ts'
import { localDateTime } from '../../../shared/time.ts'
import { usePlanFromCard } from '../live-trade/index.ts'
import { usePlanBirth } from '../day-pause/index.ts'
import { readBuildInputs } from '../plan-build/index.ts'
import { SideBox } from '../side-column/SideBox.tsx'
import { readBarsRange } from './api.ts'
import { SIGNALS_WORDS } from './locale/index.ts'
import { planText, reachedSince, sinceWindow } from './reached.ts'
import { daySummary, newestFirst, readSignalsOpen, signalRowView, summaryText, writeSignalsOpen } from './rows.ts'
import { NoticeSpeaker } from './NoticeSpeaker.tsx'
import { SignalRow, type SignalPlanPress } from './SignalRow.tsx'
import { signalSeed } from './signalSeed.ts'
import styles from './Signals.module.css'

export type { SignalPlanPress } from './SignalRow.tsx'

/**
 * **The day's shadow signals — what the SP2L detector found, what the market did with each by the declared rule, and what
 * he did** (SIG-A, D-856; SIG-HIST-1, D-1075): the side column's own box, on every day — no colour that calls, no sound
 * (DS S5), no chart, no card in the feed. Today it is «سیگنال‌های امروز (سایه)», folded or open as he last left it; **a
 * past day opens folded each time**, its own title, and folding it remembers nothing. The day reads its view
 * (`useSignals`, held by `DaySideColumn` at every width) and re-reads it when a pass keeps a signal or an outcome (S4).
 *
 * **Newest first, and one press per row** (UX-11 item 29, D-1052): «ساخت پلن» opens the ordinary plan form filled from
 * the signal (`signalSeed`) — the page's one seeded-plan path (`usePlanFromCard`); nothing is written until he saves. The
 * plan keeps the signal (`signal_plans`); the row then says what became of it and offers no second. The signal stays a
 * shadow: never sent, never changed (D-388).
 */
export function SignalsBox({ view, accountId, instruments, today }: { view: SignalsDayView | null; accountId: string; instruments: readonly Instrument[]; today: boolean }) {
  const words = useWords(SIGNALS_WORDS)
  const say = useToast()
  const onPlan = usePlanFromCard()
  const [open, setOpen] = useState(() => today && readSignalsOpen(() => window.localStorage))
  const [reading, setReading] = useState<string | null>(null)
  const shut = usePlanBirth(accountId) // a new plan while the day is paused (PAUSE-1, D-1124): the press shut, with why
  const toggle = (next: boolean): void => {
    if (today) writeSignalsOpen(() => window.localStorage, next)
    setOpen(next)
  }
  const count = view?.signals.length ?? 0

  async function press(signal: Signal): Promise<void> {
    if (onPlan === undefined || shut !== null) return
    setReading(signal.id)
    try {
      // Item 29's line (D-1077): the bars since the signal, read beside the panel's inputs; a failed read opens the plan anyway.
      const now = Date.now()
      const since = sinceWindow(signal, now)
      const [inputs, range] = await Promise.all([
        readBuildInputs(accountId),
        since === null ? Promise.resolve(null) : readBarsRange(accountId, signal.symbol, since.from, since.to).catch(() => null),
      ])
      const reached = range === null ? null : reachedSince(signal, range)
      const row = signalRowView(signal)
      const first = words.plan.from(row.time, row.brokerTime, words.plan.structure[signal.context_in_force])
      const pressed = localDateTime(new Date(now).toISOString()).slice(11, 16)
      onPlan(signalSeed(signal, { ...inputs, instruments }, planText(first, reached, (levels) => words.plan.reached(pressed, levels))))
      if (since !== null && reached === null) say({ key: 'signal-price', tone: 'info', text: words.plan.notRead })
    } catch {
      say({ key: 'signal-plan', tone: 'error', text: words.plan.failed })
    } finally {
      setReading(null)
    }
  }

  return (
    <SideBox marker="data-signals-box" title={today ? words.title : words.titlePast} closeLabel={today ? words.close : words.closePast} railLabel={words.rail} open={open} onToggle={toggle}
      railCount={count > 0 ? <span className="tabular">{count}</span> : null}
      railIcon={<Icon name="trend" size="glyph" />}
      {...noticeHeadOf(today, view, accountId)}>
      <SignalList view={view} today={today} {...(onPlan === undefined ? {} : { plan: { reading, shut, press: (signal: Signal) => { void press(signal) } } })} />
    </SideBox>
  )
}

/** Today's box only: a new signal on the desktop, by his press (DESK-NOTIFY-1 part A, D-1136). A past day has none. */
export function noticeHeadOf(today: boolean, view: SignalsDayView | null, accountId: string): { readonly headAction?: ReactNode } {
  return today && view !== null ? { headAction: <NoticeSpeaker accountId={accountId} stored={view.notice} /> } : {}
}

/** The box's body, drawn from the day's view alone — what `signals.test.ts` renders. */
export function SignalList({ view, plan, today = true }: { view: SignalsDayView | null; plan?: SignalPlanPress; today?: boolean }) {
  const words = useWords(SIGNALS_WORDS)
  if (view === null) return null
  const planned = new Set(view.plans.map((link) => link.signal_id))
  const lines = new Map(view.history.map((line) => [line.signal_id, line]))
  const summary = daySummary(view.signals, view.history)
  return (
    <div className={styles.body} data-signals-list>
      {view.reading === 'OLD_CONNECTOR' && <p className={styles.note} data-signals-old-connector>{words.oldConnector}</p>}
      {view.signals.length === 0 && <p className={styles.note} data-signals-empty>{today ? words.empty : words.emptyPast}</p>}
      {view.signals.length > 0 && view.history.length > 0 && (
        <p className={styles.summary} data-signals-summary>
          {summaryText(words.summary, summary)}
        </p>
      )}
      <ol className={styles.list}>
        {newestFirst(view.signals).map((signal) => (
          <SignalRow key={signal.id} signal={signal} line={lines.get(signal.id)} planned={planned.has(signal.id)} currency={view.currency} plan={plan} />
        ))}
      </ol>
    </div>
  )
}
