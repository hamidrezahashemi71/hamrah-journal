import { useMemo, useState, type ReactNode } from 'react'

import type { PlanProposal } from '../../../shared/card-kinds/plan-proposal.ts'
import type { ClosedParts } from '../../../shared/closed-part.ts'
import type { ExitSlippages } from '../../../shared/exit-slippage.ts'
import type { LevelMovesByPosition } from '../../../shared/level-moves/timeline.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'
import type { MistakeProposal } from '../../../shared/mistakes/index.ts'
import type { MistakeSuspect } from '../../../shared/mistakes/suspects/index.ts'
import { PlanLinksContext } from '../plan-link/planLinks.ts'
import { ScenariosContext } from '../scenarios/scenarios.ts'
import { ClosedPartsContext, ExitSlippagesContext, NO_PARTS, NO_SLIPPAGE } from './broker-facts/exitFacts.ts'
import { MistakeOffersContext } from './kinds/trade/review/MistakeProposals.tsx'
import { NO_HOLDS, withHold, withoutHold, type TagHolds } from './kinds/trade/review/tagHolds.ts'
import { LevelMovesContext, NO_MOVES } from './kinds/trade/stops/levelMoves.ts'
import { NO_STAMPS, TradeStampsContext, type TradeStampsByCard } from './kinds/trade/stamps/tradeStamps.ts'
import { DayCardsContext } from './dayCards.ts'
import { BreakoutsContext, byCard } from '../breakouts/breakouts.ts'
import type { BreakoutSnapshot } from '../../../shared/schemas/breakout.ts'
import { byTrade, ReconciliationsContext } from '../edge-health/reconciliations.ts'
import type { SignalReconciliation } from '../../../shared/schemas/edge-health.ts'
import { NO_SETTLEMENTS, SettlementsContext, type Settlements } from './settlements/settlements.ts'
import { answersByCard, ContextAnswersContext } from '../trade-context/answers.ts'
import { PlanClosuresContext } from '../plan-closure/closures.ts'
import type { PlanClosure } from '../../../shared/schemas/plan-closure.ts'
import type { TradeContextRow } from '../../../shared/schemas/trade-context.ts'
import type { AfterResultFact } from '../../../shared/schemas/after-result.ts'
import { AfterResultsContext, afterResultsByCard } from '../after-result/facts.ts'

const NO_CARDS: readonly Card[] = []
const NO_PROPOSALS: readonly PlanProposal[] = []
const NO_OFFERS: readonly MistakeProposal[] = []
const NO_SUSPECTS: readonly MistakeSuspect[] = []
const NO_GROUPS: readonly ScenarioMember[] = []
const NO_CLOSURES: readonly PlanClosure[] = []

/**
 * **What the day on screen holds, for the views in the list and for the edit form alike**: what settles its cards
 * (UX-2, D-382), the cards themselves, for a form that offers one of them — a trade's pyramid (5L-B2) — and what a
 * recorded trade's plan is chosen from (5L-B-fix): the proposals and the open plans, each empty until it is read.
 *
 * One provider for the page that holds the day's read, so that page — at its length ceiling — names one thing.
 * Before the day is read there are no cards and nothing settles anything.
 *
 * And the account's either/or groups (PLAN-1), for a plan's card and its form — outermost, since nothing in a day's
 * read changes them.
 */
export function DayRead({ day, planLinks, scenarios, children }: {
  day: {
    readonly cards: readonly Card[]; readonly settlements: Settlements; readonly mistake_proposals: readonly MistakeProposal[]
    readonly exit_slippage?: ExitSlippages; readonly closed_parts?: ClosedParts; readonly level_moves?: LevelMovesByPosition
    readonly trade_stamps?: TradeStampsByCard; readonly breakouts?: readonly BreakoutSnapshot[]
    readonly reconciliations?: readonly SignalReconciliation[]; readonly mistake_suspects?: readonly MistakeSuspect[]
    readonly context_answers?: readonly TradeContextRow[]; readonly closures?: readonly PlanClosure[]; readonly after_result?: readonly AfterResultFact[]
  } | null | undefined
  planLinks: { readonly proposals: readonly PlanProposal[] | null; readonly openPlans: readonly Card[] | null; readonly onLinked: () => void }
  /** `members` is null until they are read; `suggested` is the plan a new one made from the calculator is offered. */
  scenarios: { readonly members: readonly ScenarioMember[] | null; readonly suggested: string | null }
  children: ReactNode
}) {
  const breakouts = useMemo(() => byCard(day?.breakouts), [day?.breakouts])
  const contextAnswers = useMemo(() => answersByCard(day?.context_answers), [day?.context_answers])
  const afterResults = useMemo(() => afterResultsByCard(day?.after_result), [day?.after_result])
  const reconciliations = useMemo(() => byTrade(day?.reconciliations), [day?.reconciliations])
  const [holds, setHolds] = useState<TagHolds>(NO_HOLDS) // a card a one-press tag is being written to (SMB7-A, m3)
  return (
    <ScenariosContext value={{ members: scenarios.members ?? NO_GROUPS, suggested: scenarios.suggested }}>
    <SettlementsContext value={day?.settlements ?? NO_SETTLEMENTS}>
      <DayCardsContext value={day?.cards ?? NO_CARDS}>
        <PlanLinksContext value={{ proposals: planLinks.proposals ?? NO_PROPOSALS, openPlans: planLinks.openPlans ?? NO_CARDS, onLinked: planLinks.onLinked }}>
          {/* The mistakes the guard measured on the day's trades (session 6), and those their own facts suggest (SMB7-A):
              read with the day, re-read by the same reload. */}
          <MistakeOffersContext value={{ proposals: day?.mistake_proposals ?? NO_OFFERS, suspects: day?.mistake_suspects ?? NO_SUSPECTS,
            holds, hold: (card) => { setHolds((now) => withHold(now, card)) }, release: (id) => { setHolds((now) => withoutHold(now, id)) },
            onTagged: planLinks.onLinked }}>
            {/* Each stop or target fill's slippage (EXIT-PRICE part 1): derived by the day read, for the result and the outcome line. */}
            <ExitSlippagesContext value={day?.exit_slippage ?? NO_SLIPPAGE}>
              {/* And the part of its trade each close closed, when it was only a part (UX-5): derived by the same read. */}
              <ClosedPartsContext value={day?.closed_parts ?? NO_PARTS}>
                {/* Each position's stop and target moves (STOP-HIST-1), for the #trade card's history line. */}
                <LevelMovesContext value={day?.level_moves ?? NO_MOVES}>
                  {/* And each trade's entry stamps (GREEN-1), for the #trade card's line under its position. */}
                  <TradeStampsContext value={day?.trade_stamps ?? NO_STAMPS}>
                    {/* And each #plan's and #trade's breakout snapshot (BRK-1), for the card's one line. */}
                    <BreakoutsContext value={breakouts}>
                      {/* And each trade taken from a shadow signal, its backtest beside it (SIG-C), for the #trade's line. */}
                      <ReconciliationsContext value={reconciliations}>
                        {/* And each trade's five context answers, written once after it opened (SMB7-B), for its line. */}
                        <ContextAnswersContext value={contextAnswers}><PlanClosuresContext value={day?.closures ?? NO_CLOSURES}>
                          {/* And each closing result's answers after it (HOUG-1), for the line under the result. */}
                          <AfterResultsContext value={afterResults}>{children}</AfterResultsContext>
                        </PlanClosuresContext></ContextAnswersContext>
                      </ReconciliationsContext>
                    </BreakoutsContext>
                  </TradeStampsContext>
                </LevelMovesContext>
              </ClosedPartsContext>
            </ExitSlippagesContext>
          </MistakeOffersContext>
        </PlanLinksContext>
      </DayCardsContext>
    </SettlementsContext>
    </ScenariosContext>
  )
}
