import { Fragment, type ReactNode } from 'react'

import { formatMinor } from '../../../../shared/money.ts'
import { useWords } from '../../../app/locale/useWords.ts'
import { useLocalTip } from '../../local-clock/useLocalTip.ts'
import { useDateVeil } from '../../sim/dateVeil.ts'
import { clockTime } from '../time.ts'
import { brokerClockText, brokerStampText, hasBrokerFacts, type BrokerFacts } from './brokerFacts.ts'
import { exitPriceText, type ExitPrice } from './exitFacts.ts'
import { BROKER_FACTS_WORDS } from './locale/index.ts'
import styles from './BrokerFacts.module.css'

/**
 * **The broker's figures, in the three places they are read** (day 23A) — three components rather than one
 * with a `variant` flag (rule 12): each place draws different things, and a flag would be three layouts
 * behind one name.
 *
 * Every value is the broker's own and is shown exactly: a commission of `-0.07 USD`, a swap of a real
 * `0.00 USD`. A column that is null is not drawn at all — absent is absent, never a zero nobody read.
 */

interface FactsProps {
  /** A `#result` carries its exit price too (0024); on every other card those two keys are null and nothing is drawn. */
  facts: Partial<BrokerFacts & ExitPrice> | undefined
  currency: string
}

/** On the card, under the position: what the broker charged. */
export function BrokerCostsLine({ facts, currency }: FactsProps) {
  const words = useWords(BROKER_FACTS_WORDS)
  const costs = [
    [words.commission, facts?.commission_minor],
    [words.swap, facts?.swap_minor],
  ] as const
  if (costs.every(([, minor]) => minor === null || minor === undefined)) return null
  return (
    <p className={styles.line}>
      {costs.map(([label, minor]) =>
        minor === null || minor === undefined ? null : (
          <span key={label} className={styles.part}>
            <span className={styles.label}>{label}</span>
            <span className={styles.value} dir="ltr">{`${formatMinor(minor)} ${currency}`}</span>
          </span>
        ),
      )}
    </p>
  )
}

/**
 * Under the card's own time — `broker 11:35:33` — so the two clocks are read side by side.
 *
 * **Stacked, inside the time column** (day 23B-1b): the label on its own line, which may wrap between its words
 * («ساعت بروکر»), then the stamp, which breaks only between its date and its time. As one unbreakable line it ran out
 * of the 4rem column into the summary beside it (seen live on 2026-10-06; `e2e/broker-stamp.spec.ts` holds it).
 * The spaces stay in the text, so it still reads `broker 2026-10-06 11:35:33`.
 *
 * Its tooltip is the same instant on his clock — the card's own `at`, placed by the server with the measured clock
 * (D-348) — unless he turned his clock off (WRAP-3-LIVE item 2, D-763).
 */
export function BrokerClock({ stamp, day, at }: { stamp: string | null; day: string; at: string }): ReactNode {
  const words = useWords(BROKER_FACTS_WORDS)
  const veil = useDateVeil()
  const tip = useLocalTip(clockTime(at))
  if (stamp === null) return undefined
  const parts = brokerClockText(stamp, day, veil === null ? 'shown' : 'veiled').split(' ')
  return (
    <span className={styles.clock} title={tip} data-broker-clock data-local-tip={tip}>
      <span>{words.brokerClock}</span>{' '}
      <bdi dir="ltr" className={styles.clockValue}>
        {parts.map((part, index) => (
          <Fragment key={part}>
            {index > 0 && ' '}
            <span className={styles.clockPart}>{part}</span>
          </Fragment>
        ))}
      </bdi>
    </span>
  )
}

/**
 * In the form, as a read-out: nothing here is typed: the day sync and the automatic recording write these three. A
 * live region of label-then-value spans, which is the shape `readForm` sweeps — so `screen-vs-row.ts` holds
 * each against the row the save writes (the 21B exemption, retired here).
 */
export function BrokerFactsReadout({ facts, currency }: FactsProps) {
  const words = useWords(BROKER_FACTS_WORDS)
  if (!hasBrokerFacts(facts)) return null
  const figures: [string, string | null][] = [
    [words.commission, money(facts.commission_minor, currency)],
    [words.swap, money(facts.swap_minor, currency)],
    [words.brokerTime, facts.mt5_broker_time === null || facts.mt5_broker_time === undefined ? null : brokerStampText(facts.mt5_broker_time)],
    // What the closing deal was filled at (EXIT-PRICE part 1) — the card's own column, so the screen is held to the row.
    [words.exitPrice, exitPriceText(facts)],
  ]
  return (
    <div className={styles.readout} aria-live="polite">
      {figures.map(([label, value]) =>
        value === null ? null : (
          <span key={label} className={styles.part}>
            <span className={styles.label}>{label}</span>
            <span className={styles.value} dir="ltr">{value}</span>
          </span>
        ),
      )}
    </div>
  )
}

function money(minor: number | null | undefined, currency: string): string | null {
  return minor === null || minor === undefined ? null : `${formatMinor(minor)} ${currency}`
}
