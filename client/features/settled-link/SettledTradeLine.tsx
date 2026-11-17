import { createContext, useContext, type ReactNode } from 'react'

import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { Button } from '../../design/index.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import { useDayCards } from '../cards/dayCards.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { clockTime } from '../cards/time.ts'
import { useGoToCard } from '../position-feed/useGoToCard.ts'
import { SETTLED_WORDS } from './locale/index.ts'
import { planOfTrade, settledTradeOf, tradeOfPlan } from './pairs.ts'
import styles from './SettledTradeLine.module.css'

/** The day list's «go to a card» — null outside it (the bin, a test): the line then says the time and offers no press. */
export const GoToCardContext = createContext<((cardId: string) => void) | null>(null)

/** Around the day's list, where its folds and filter live: the press unfolds the trade and clears a filter hiding it. */
export function GoToCardScope({ folds, filter, children }: { folds: CardFolds; filter: DayFilter; children: ReactNode }) {
  return <GoToCardContext value={useGoToCard(folds, filter)}>{children}</GoToCardContext>
}

/**
 * **«از معاملهٔ 10:55 · رفتن به معامله»** (UX-8 B4, D-980) — one quiet line on a #result naming the #trade it closed,
 * and a press that goes to it, unfolded and flashed (`useGoToCard`, FIELD-1G). Nothing when the trade is not on this
 * day's page. No reordering and no attach: the two cards stay where their times put them.
 */
export function SettledTradeLine({ card }: { card: Pick<Card, 'id' | 'day' | 'deleted_at' | 'settles_card_id'> }) {
  const words = useWords(SETTLED_WORDS)
  const trade = settledTradeOf(card, useDayCards())
  return trade === null ? null : <LinkLine to={trade} text={words.line(clockTime(trade.occurred_at))} go={words.go} link="settled" />
}

type PlanLinked = Pick<Card, 'id' | 'day' | 'deleted_at' | 'occurred_at' | 'from_plan_card_id'>

/** **«معاملهٔ 16:04 · رفتن به معامله»** on a #plan a #trade was recorded from (UX-9 4d, D-1012) — B4's line and press. */
export function PlanTradeLine({ card }: { card: PlanLinked }) {
  const words = useWords(SETTLED_WORDS)
  const trade = tradeOfPlan(card, useDayCards())
  return trade === null ? null : <LinkLine to={trade} text={words.planTrade(clockTime(trade.occurred_at))} go={words.go} link="plan" />
}

/** **«از پلن 16:02 · رفتن به پلن»** on a #trade recorded from a #plan of the same day (UX-9 4d, D-1012). */
export function TradePlanLine({ card }: { card: PlanLinked }) {
  const words = useWords(SETTLED_WORDS)
  const plan = planOfTrade(card, useDayCards())
  return plan === null ? null : <LinkLine to={plan} text={words.tradePlan(clockTime(plan.occurred_at))} go={words.goPlan} link="plan" />
}

/**
 * The one quiet line: the other card's time in words, and the press to it where the day list gives one. `link` names
 * which pair it is for the tests and the stylesheet — a result's settled trade (B4) or a plan's trade (UX-9).
 */
function LinkLine({ to, text, go, link }: { to: Pick<Card, 'id'>; text: string; go: string; link: 'settled' | 'plan' }) {
  const goTo = useContext(GoToCardContext)
  const marks = link === 'settled' ? { 'data-settled-link': to.id } : { 'data-plan-link': to.id }
  const press = link === 'settled' ? { 'data-settled-go': '' } : { 'data-plan-go': '' }
  return (
    <p className={styles.line} {...marks}>
      <span dir="auto">{text}</span>
      {goTo !== null && <Button size="sm" variant="ghost" onClick={() => { goTo(to.id) }} {...press}>{go}</Button>}
    </p>
  )
}
