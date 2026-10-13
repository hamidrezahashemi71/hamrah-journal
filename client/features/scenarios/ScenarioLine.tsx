import { Fragment } from 'react'

import { getCardKind } from '../../../shared/card-kinds/index.ts'
import type { Card } from '../../../shared/schemas/card.ts'
import type { ScenarioMember } from '../../../shared/schemas/scenario.ts'
import { useWords } from '../../app/locale/useWords.ts'
import { useDayCards } from '../cards/dayCards.ts'
import { clockTime } from '../cards/time.ts'
import { shortDayLabel } from '../journal/month.ts'
import { SCENARIO_WORDS } from './locale/index.ts'
import { useScenarios } from './scenarios.ts'
import { alternativesOf, isNotTaken } from '../../../shared/scenarios/standing.ts'
import styles from './Scenario.module.css'

/**
 * **A plan among its either/or alternatives, on the plan itself** (PLAN-1): which analysis it was drawn from, which
 * other plans it is an alternative to, and — once one of those was filled while this one is still open — that it was
 * not taken, with the reminder to delete its pending order in MetaTrader.
 *
 * Quiet lines under the position, like a closure: facts to scan, no colour. **Nothing here is stored and nothing acts**
 * — "not taken" is derived on every render (`standing.ts`), and the journal never places, modifies or cancels an order
 * (SPEC §2). The reminder goes when the plan closes: he withdraws it, or the sync reads its order's end.
 *
 * Renders nothing for a plan that stands alone and was drawn from no analysis — which is every plan before 0030.
 */
export function ScenarioLine({ card }: { card: Pick<Card, 'id' | 'kind' | 'day' | 'scenario_label' | 'analysis_card_id'> }) {
  const words = useWords(SCENARIO_WORDS)
  const { members } = useScenarios()
  const dayCards = useDayCards()
  const alternatives = alternativesOf(members, card.id)
  const analysis = card.analysis_card_id === null ? null : (dayCards.find((one) => one.id === card.analysis_card_id) ?? 'elsewhere')
  if (alternatives.length === 0 && analysis === null && card.scenario_label === null) return null

  const hashtag = getCardKind(card.kind).hashtag
  const notTaken = isNotTaken(members, card.id)
  return (
    <div className={styles.block} data-scenario={notTaken ? 'not-taken' : 'standing'}>
      {card.scenario_label !== null && <p className={styles.name} dir="auto" data-scenario-label>{card.scenario_label}</p>}
      {analysis !== null && (
        <p className={styles.line} data-scenario-analysis>
          {analysis === 'elsewhere' ? words.drawnFromAnother : words.drawnFrom(clockTime(analysis.occurred_at))}
        </p>
      )}
      {alternatives.length > 0 && (
        <p className={styles.line} data-scenario-siblings>
          {words.siblings(
            alternatives.map((member, index) => (
              <Fragment key={member.id}>
                {index > 0 && <span aria-hidden="true" className={styles.dot}>·</span>}
                <bdi data-scenario-sibling={member.state}>{nameOf(member, hashtag, card.day)}</bdi>
              </Fragment>
            )),
          )}
        </p>
      )}
      {notTaken && (
        <p className={styles.notTaken} role="note" data-scenario-not-taken>
          <strong>{words.notTaken}</strong> {words.deleteOrderReminder}
        </p>
      )}
    </div>
  )
}

/** An alternative as he reads it: his own name for it, or `#plan 14:20` — with its day when it is not this card's. */
function nameOf(member: ScenarioMember, hashtag: string, day: string): string {
  if (member.label !== null) return member.label
  const time = clockTime(member.occurred_at)
  return member.day === day ? `${hashtag} ${time}` : `${hashtag} ${shortDayLabel(member.day)} ${time}`
}
