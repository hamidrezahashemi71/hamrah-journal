import { useId, useState } from 'react'

import type { SignalHistoryRow } from '../../../shared/schemas/signal-history.ts'
import type { Signal } from '../../../shared/schemas/signal.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button, Money } from '../../design/index.ts'
import { ShutTip } from '../day-pause/index.ts'
import { SIGNALS_WORDS } from './locale/index.ts'
import { signalRowView, signedR, verdictWord } from './rows.ts'
import styles from './Signals.module.css'

/** A row's «ساخت پلن»: which row is reading, and what a press does — absent where no plan can be opened. */
export interface SignalPlanPress {
  readonly reading: string | null
  /** Why no plan can be made now — the day is paused (PAUSE-1, D-1124): the press `aria-disabled`, its tooltip saying it. */
  readonly shut: string | null
  readonly press: (signal: Signal) => void
}

/**
 * **One shadow signal, one line** (SIG-HIST-1, D-1075): time · side · what the market did by the declared rule and its R
 * · what he did (his own R beside, when he took it) · the rule's day when it would not have taken it (his Q2, apart) ·
 * «ساخت پلن» (UX-11 item 29). The time and side are the row's press: under it, the levels, the structure, the news, the
 * broker's minute and the walk's money — drawn always and hidden while folded (§4 Accordion), never a second card.
 * No colour for a side; money only through `Money` (law 8).
 */
export function SignalRow({ signal, line, planned, currency, plan }: {
  signal: Signal
  line: SignalHistoryRow | undefined
  planned: boolean
  currency: string
  plan?: SignalPlanPress | undefined
}) {
  const words = useWords(SIGNALS_WORDS)
  const [open, setOpen] = useState(false)
  const detail = useId()
  const row = signalRowView(signal)
  const verdict = line === undefined ? null : verdictWord(line.verdict)
  const judged = line?.verdict.state === 'JUDGED' ? line.verdict : null
  // A plan linked but no line read yet (an older answer): the link alone says «plan made», as item 29's row did.
  const action = line?.action ?? (planned ? 'PLAN_MADE' : null)
  return (
    <li className={styles.row} title={words.brokerTime(row.brokerTime)} data-signal-side={row.side} data-signal-verdict={line?.verdict.state} data-signal-action={action ?? undefined}>
      <button type="button" className={styles.press} aria-expanded={open} aria-controls={detail} aria-label={words.details(row.time)} onClick={() => { setOpen(!open) }} data-signal-press>
        <span className="tabular" dir="ltr">{row.time}</span> <span>{words.side[row.side]}</span>
      </button>
      {verdict !== null && (
        <span data-signal-outcome>
          {verdict.what === 'outcome' ? words.outcome[verdict.outcome] : words.verdict[verdict.verdict]}
          {judged !== null && judged.outcome !== 'UNFILLED' && <> <bdi className="tabular" dir="ltr">{signedR(judged.r_hundredths)}</bdi></>}
        </span>
      )}
      {action !== null && (
        <span className={styles.quiet} data-signal-did {...(planned ? { 'data-signal-planned': '' } : {})}>
          {words.action[action]}
          {line?.real.state === 'CLOSED' && line.real.r_hundredths !== null && <> <bdi className="tabular" dir="ltr">{signedR(line.real.r_hundredths)}</bdi></>}
          {line?.real.state === 'OPEN' && <> {words.realOpen}</>}
        </span>
      )}
      {judged !== null && judged.day_rule !== 'TAKEN' && (
        <span className={styles.quiet} title={words.dayRuleTitle[judged.day_rule]} data-signal-day-rule={judged.day_rule}>{words.dayRule[judged.day_rule]}</span>
      )}
      {!planned && plan !== undefined && (
        <ShutTip shut={plan.shut}>
          <Button variant="ghost" size="sm" disabled={plan.reading !== null} aria-disabled={plan.shut === null ? undefined : true} onClick={() => { plan.press(signal) }} data-signal-plan>
            {plan.reading === row.id ? words.plan.reading : words.plan.make}
          </Button>
        </ShutTip>
      )}
      <div id={detail} className={styles.detail} hidden={!open} data-signal-detail>
        <bdi className="tabular" dir="ltr">{words.levels(row.e1, row.sl, row.tp)}</bdi>
        <span>{words.context[row.context]}</span>
        {row.news === 'BLOCKED' && <span data-signal-news="BLOCKED">{words.news}</span>}
        {row.news === 'UNKNOWN' && <span data-signal-news="UNKNOWN">{words.newsUnknown}</span>}
        <span>{words.brokerTime(row.brokerTime)}</span>
        {judged !== null && judged.outcome !== 'UNFILLED' && (
          <span data-signal-money>{words.hypothetical} <Money minor={Math.abs(judged.net_minor)} tone={judged.net_minor > 0 ? 'profit' : judged.net_minor < 0 ? 'loss' : 'plain'} currency={currency} signed={judged.net_minor !== 0} /></span>
        )}
      </div>
    </li>
  )
}
