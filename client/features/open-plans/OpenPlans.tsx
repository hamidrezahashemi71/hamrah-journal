import { useId } from 'react'

import { kindRecordedFrom } from '../../../shared/card-kinds/index.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import type { Resource } from '../../app/useResource.ts'
import { Button } from '../../design/index.ts'
import { COMMON_WORDS } from '../../design/locale/index.ts'
import { RecordButton } from '../cards/RecordButton.tsx'
import { PositionSummary } from '../cards/risk/PositionSummary.tsx'
import { clockTime } from '../cards/time.ts'
import { shortDayLabel } from '../journal/month.ts'
import { OPEN_PLANS_WORDS } from './locale/index.ts'
import { OpenRiskLine } from './OpenRisk.tsx'
import styles from './OpenPlans.module.css'

/**
 * **What he currently has working** — every plan no trade has been recorded from, across the whole
 * account. `PHASE2_PLAN_CARD_SPEC.md` Part 2 §9.
 *
 * ## Where it lives, and why
 *
 * A strip on the month page, **above the day tabs**, visible whichever day is selected — or none. He
 * asked for this so the app can sit open beside TradingView and MetaTrader and answer the question at
 * a glance, so it must not be behind navigation: a plan written before the London open is still
 * working when the tab has moved on to tomorrow. Not a sidebar, which would narrow the card list in a
 * window that already shares the screen with two others; not a route, which is navigation.
 *
 * ## Nothing to mark, nothing to refresh
 *
 * A plan leaves the list the moment a trade links to it, because the list is a query (D-107). The page
 * re-reads it after every write, as it does the day and the balance.
 *
 * Each row is the same position line the plan's card prints (`PositionSummary`), its words when it
 * has no position yet, a link to its day, and the button — dense, because a journal is scanned.
 */
interface OpenPlansProps {
  plans: Resource<Card[]>
  instruments: readonly Instrument[]
  /** The account's either/or groups, for the total: `null` while they load, when every plan counts in full. */
  scenarios: readonly ScenarioMember[] | null
  currency: string
  /**
   * False until the balance has loaded: a recorded trade's risk percentage is worked out against it
   * when the form opens (`openingDraft`), and there is no honest percentage of an unknown balance.
   */
  canRecord: boolean
  /** The balance now — what the open-plans total is a percentage of. `null` while it loads (D-204). */
  balanceMinor: number | null
  onRecord: (plan: Card) => void
  onOpenDay: (day: string) => void
}

const NO_GROUPS: readonly ScenarioMember[] = []

export function OpenPlans({ plans, instruments, scenarios, currency, canRecord, balanceMinor, onRecord, onOpenDay }: OpenPlansProps) {
  const headingId = useId()
  const words = useWords(OPEN_PLANS_WORDS)
  const common = useWords(COMMON_WORDS)
  const list = plans.data ?? []

  return (
    <section className={styles.strip} aria-labelledby={headingId}>
      <h2 className={styles.heading} id={headingId}>
        {words.heading}
        {plans.data !== null && <span className={styles.count}>{list.length}</span>}
      </h2>

      {plans.error !== null ? (
        <p className={styles.error} role="alert">
          {plans.error}{' '}
          <Button variant="ghost" size="sm" onClick={plans.reload}>
            {common.tryAgain}
          </Button>
        </p>
      ) : plans.data === null ? (
        <p className={styles.muted}>…</p>
      ) : list.length === 0 ? (
        // UX rule 8: say what puts something here.
        <p className={styles.muted}>{words.empty}</p>
      ) : (
        <>
          <OpenRiskLine plans={list} instruments={instruments} scenarios={scenarios ?? NO_GROUPS} currency={currency} balanceMinor={balanceMinor} />
          <ul className={styles.list}>
            {list.map((plan) => {
              const recordsAs = kindRecordedFrom(plan.kind)
              return (
                <li key={plan.id} className={styles.row}>
                  <Button variant="ghost" size="sm" onClick={() => { onOpenDay(plan.day) }}>
                    {/* `15 Sep 13:32` read `Sep 13:32 15` in a right-to-left page until isolated (D-155). */}
                    <span className={styles.when} dir="ltr">
                      {shortDayLabel(plan.day)} {clockTime(plan.occurred_at)}
                    </span>
                  </Button>
                  <div className={styles.content}>
                    <PositionSummary card={plan} instruments={instruments} currency={currency} />
                    {plan.body !== '' && (
                      <p className={styles.body} dir="auto" title={plan.body}>
                        {plan.body}
                      </p>
                    )}
                  </div>
                  {canRecord && recordsAs !== null && (
                    <RecordButton kind={recordsAs.id} onRecord={() => { onRecord(plan) }} />
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
