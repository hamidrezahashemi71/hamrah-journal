import { createContext, useContext, type ReactNode } from 'react'

import { planOutcomeOf, resultTradeOf, type PlanOutcome, type ResultTrade } from '../../../shared/plan-outcome.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useLanding, type Landing } from '../../app/useLanding.ts'
import { Button, Money, useToast } from '../../design/index.ts'
import type { DayFilter } from '../card-filter/useCardFilter.ts'
import { useSettlingCards } from '../cards/index.ts'
import { useDayCards } from '../cards/dayCards.ts'
import { useBalanceVeil, Veiled } from '../day-rules/index.ts'
import type { CardFolds } from '../cards/fold/useCardFolds.ts'
import { clockTime } from '../cards/time.ts'
import { useGoToCard } from '../position-feed/useGoToCard.ts'
import { SETTLED_WORDS } from './locale/index.ts'
import { planOfTrade, settledTradeOf, tradeOfPlan } from './pairs.ts'
import styles from './SettledTradeLine.module.css'

/** The day list's «go to a card» — null outside it (the bin, a test): the line then says the time and offers no press. */
export const GoToCardContext = createContext<((cardId: string) => void) | null>(null)

/** The address's card on the day drawn (`dayLandingOf`), and the day's cards — not only those the filter shows. */
export type DayCardLanding = Landing & { readonly cards: readonly Pick<Card, 'id'>[] }

/**
 * Around the day's list, where its folds and filter live: the press unfolds the trade and clears a filter hiding it. And
 * the address's `card=` (SEARCH-1 commit 4, D-1178): once this day is drawn, the same go-to, once, then the address
 * without it — or, when the card is no longer on this day, one toast that says so and his filter left as it was.
 */
export function GoToCardScope({ folds, filter, landing, children }: { folds: CardFolds; filter: DayFilter; landing: DayCardLanding | null; children: ReactNode }) {
  const goTo = useGoToCard(folds, filter)
  const say = useToast()
  const words = useWords(SETTLED_WORDS)
  useLanding(landing, (card) => {
    if (landing?.cards.some((one) => one.id === card) === true) goTo(card)
    else say({ key: 'card-gone', tone: 'info', text: words.cardGone })
  })
  return <GoToCardContext value={goTo}>{children}</GoToCardContext>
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

/**
 * **A #result's trade, once read** (UX-13 item 2, D-1151): the trade it settles when this day holds it (B4's rule,
 * `settledTradeOf`) and what became of it — what the result's ground reads (`resultGroundOf`).
 */
export function useResultTrade(result: Pick<Card, 'id' | 'day' | 'deleted_at' | 'settles_card_id'>): ResultTrade {
  const trade = settledTradeOf(result, useDayCards())
  const settling = useSettlingCards(trade?.id ?? '')
  return resultTradeOf(result, trade, settling)
}

type PlanLinked = Pick<Card, 'id' | 'day' | 'deleted_at' | 'occurred_at' | 'from_plan_card_id'>

/** A plan's trade on the day, what became of it, and whether its net is veiled — what its line and its ground read. */
export interface PlanTrade {
  readonly trade: Card | null
  readonly outcome: PlanOutcome
  /** The net is today's money while the balance is hidden (G8): «••••» on the line, and no ground (D-1065). */
  readonly veiled: boolean
}

/**
 * **A plan's trade, once read** (UX-11 item 17, D-1065): the day's trade recorded from it (B4's rule, same day), what
 * became of it (`planOutcomeOf`), and the veil of the day its last close was filed on — the trade card's own rule
 * (`OutcomeLine`). The plan's line and the plan's ground read this one answer, so they can never disagree.
 */
export function usePlanTrade(plan: PlanLinked & Pick<Card, 'account_id'>): PlanTrade {
  const trade = tradeOfPlan(plan, useDayCards())
  const settling = useSettlingCards(trade?.id ?? '')
  const veil = useBalanceVeil(plan.account_id)
  const outcome = planOutcomeOf(trade, settling)
  return { trade, outcome, veiled: outcome.state === 'closed' && veil.veiled(outcome.last_day) }
}

/**
 * **«پر شد: معاملهٔ 16:04 · +125.50 USD · رفتن به معامله»** on a #plan a #trade was recorded from (UX-9 4d, D-1012) —
 * B4's line and press, and since UX-11 item 17 (D-1065) the trade's net once it closed whole: law 1, the words say what
 * the plan's ground shows. «••••» while that day's balance is hidden; nothing while the trade is open.
 */
export function PlanTradeLine({ card, currency }: { card: PlanLinked & Pick<Card, 'account_id'>; currency: string }) {
  const words = useWords(SETTLED_WORDS)
  const { trade, outcome, veiled } = usePlanTrade(card)
  if (trade === null) return null
  const net = outcome.state !== 'closed' ? undefined : (
    <Veiled veiled={veiled}>
      {outcome.net_minor === 0 ? <Money minor={0} currency={currency} /> : <Money minor={Math.abs(outcome.net_minor)} tone={outcome.net_minor > 0 ? 'profit' : 'loss'} currency={currency} signed />}
    </Veiled>
  )
  return <LinkLine to={trade} text={words.planTrade(clockTime(trade.occurred_at))} figure={net} go={words.go} link="plan" />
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
function LinkLine({ to, text, figure, go, link }: { to: Pick<Card, 'id'>; text: string; figure?: ReactNode; go: string; link: 'settled' | 'plan' }) {
  const goTo = useContext(GoToCardContext)
  const marks = link === 'settled' ? { 'data-settled-link': to.id } : { 'data-plan-link': to.id }
  const press = link === 'settled' ? { 'data-settled-go': '' } : { 'data-plan-go': '' }
  return (
    <p className={styles.line} {...marks}>
      <span dir="auto">{text}</span>
      {figure !== undefined && <span data-plan-net> · {figure}</span>}
      {goTo !== null && <Button size="sm" variant="ghost" onClick={() => { goTo(to.id) }} {...press}>{go}</Button>}
    </p>
  )
}
