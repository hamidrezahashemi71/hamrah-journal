import { formatMinor } from '../../../shared/money.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { Instrument } from '../../../shared/schemas/instrument.ts'
import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { formatPct } from '../cards/risk/format.ts'
import { OPEN_PLANS_WORDS } from './locale/index.ts'
import { openRiskOf, openRiskPctBp, openRiskWith } from './openRisk.ts'
import styles from './OpenRisk.module.css'

/**
 * **Risk in open plans, said in two places** (14, D-204): under the strip's heading, and on the plan form at the
 * moment it can still change what he writes. The arithmetic is `openRisk.ts`; these only place and word it.
 *
 * Neither is inside the heading — the strip is found by its name, `Open plans` — and neither is a span in a live
 * read-out, which `readForm` would take for a figure of the card.
 */

/** The strip's line: the total, and in words what it does not count. */
export function OpenRiskLine({
  plans,
  instruments,
  scenarios,
  currency,
  balanceMinor,
}: {
  plans: readonly Card[]
  instruments: readonly Instrument[]
  /** The account's either/or groups: alternatives count once, at the largest, until one is filled (PLAN-1). */
  scenarios: readonly ScenarioMember[]
  currency: string
  /** The balance now. `null` while it loads: the money shows, the percentage waits. */
  balanceMinor: number | null
}) {
  const words = useWords(OPEN_PLANS_WORDS).risk
  const { riskMinor, counted, groupedOnce } = openRiskOf(plans, instruments, undefined, scenarios)
  const pct = openRiskPctBp(riskMinor, balanceMinor)

  return (
    <div className={styles.line}>
      <p className={styles.total}>
        <span className={styles.label}>{words.label}</span>{' '}
        <span className={styles.value} dir="ltr">
          {counted === 0
            ? '—'
            : `${formatMinor(riskMinor)} ${currency}${pct === null ? '' : ` · ${formatPct(pct)}`}`}
        </span>
      </p>
      <p className={styles.boundary}>{words.boundary}</p>
      {groupedOnce > 0 && <p className={styles.boundary} data-open-risk-grouped>{words.groupedOnce}</p>}
    </div>
  )
}

/**
 * The plan form's line — *"With your 2 open plans, this takes you to 2.80%."* Advice, before the fact; read by
 * nothing that saves.
 *
 * Shown for a new plan and for an edit of a plan that is still open (which is left out of the sum and counted
 * through what is on screen instead). Not for a plan a trade was already recorded from: "this takes you to" would
 * be about a position that is no longer a plan. Silent while anything it needs is unknown.
 */
export function OpenRiskAdvice({
  editingId,
  thisRiskMinor,
  openPlans,
  instruments,
  scenarios,
  balanceMinor,
}: {
  /** The card being edited, or `undefined` for a new one. */
  editingId: string | undefined
  /** The realised risk the form shows for this plan. */
  thisRiskMinor: number | null
  openPlans: readonly Card[] | null
  instruments: readonly Instrument[]
  scenarios: readonly ScenarioMember[]
  /** The balance **now** — not the card's frozen one: the total is a fact about today's account. */
  balanceMinor: number | null
}) {
  const words = useWords(OPEN_PLANS_WORDS).risk
  if (openPlans === null || thisRiskMinor === null) return null
  if (editingId !== undefined && !openPlans.some((plan) => plan.id === editingId)) return null

  // With the plan on screen in its own group: beside an alternative it is the larger of the two, not their sum.
  const total = openRiskWith(openPlans, instruments, { id: editingId, riskMinor: thisRiskMinor }, scenarios)
  const pct = openRiskPctBp(total.riskMinor, balanceMinor)
  if (total.others === 0 || pct === null) return null

  return (
    <p className={styles.advice} role="status">
      {words.withThisPlan(total.others, formatPct(pct))}
    </p>
  )
}
