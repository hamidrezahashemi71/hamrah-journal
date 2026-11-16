import { movesByPosition } from '../../shared/level-moves/timeline.ts'
import { UNKNOWN_NEWS_DAY, type NewsDay } from '../../shared/news/news-days.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { Db } from '../db/connection.ts'
import { isPlan, isTrade, type DayReviewInput } from '../domain/day-review/input.ts'
import { listAllAiSources } from '../repository/ai-sources.ts'
import { listCountedAlertsOfBrokerDay } from '../repository/alert-events.ts'
import { listTicketedCards } from '../repository/card-batch.ts'
import { listCardsByDay } from '../repository/cards.ts'
import { listDayContexts } from '../repository/day-contexts.ts'
import { getDayEnd } from '../repository/day-ends.ts'
import { listClosingSweepsOfCards } from '../repository/plan-sweeps.ts'
import { listDayMoods } from '../repository/day-moods.ts'
import { getGuardSettings } from '../repository/guard-settings.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listLevelMoves } from '../repository/level-moves.ts'
import { listClosuresByCards } from '../repository/plan-closures.ts'
import { getLockDay } from '../repository/pyramid-facts.ts'
import { listRecordedFrom } from '../repository/recorded-cards.ts'
import { listScenarioMembers } from '../repository/scenario-groups.ts'
import { listSettledCards, listSettlingCards } from '../repository/settling-cards.ts'
import { listAllSetups } from '../repository/setups.ts'
import { getAccount } from '../repository/accounts.ts'
import { openFindings, ruleFindings } from '../../shared/survive/consistency.ts'
import { countWaitTasksDone } from '../repository/wait-tasks.ts'
import { readStampInput } from './trade-stamps-input.ts'
import { shownTipsOf } from '../tips/look.ts'

const ids = (cards: readonly Card[]): string[] => cards.map((card) => card.id)
const named = (values: readonly (string | null)[]): string[] => [...new Set(values.flatMap((value) => (value === null ? [] : [value])))]

/**
 * **Everything a day's facts are computed from, read once** (DAY-REVIEW-1, D-541) — the day's own cards, and the cards
 * on the other end of each of their links, wherever those are filed; then what the guard logged for the day.
 *
 * `day` is his journal day (the tab), and the review is of the broker's day of that date — the day the gate waits for.
 * **What the guard logged is read by the BROKER's day, alerts and lock row alike** (`data-integrity-reviewer`): an alert
 * carries both days, and one that fires just after his midnight still belongs to the broker's day before — its
 * day-start balance and its budget are that day's. Read by his local day, as the day's strip shows them, it would
 * freeze yesterday's budget into today's review.
 *
 * Reads only, composed here as `day-attachments.ts` composes the day's own read: the repository holds each query, the
 * domain holds `dayFacts`, and neither imports the other.
 */
export function readDayReviewInput(db: Db, accountId: string, day: string, news: NewsDay = UNKNOWN_NEWS_DAY): DayReviewInput {
  const cards = listCardsByDay(db, accountId, day)
  const trades = cards.filter(isTrade)
  const plans = cards.filter(isPlan)

  const recorded = listRecordedFrom(db, accountId, ids(plans))
  const linkedPlans = listSettledCards(db, accountId, named(trades.map((trade) => trade.from_plan_card_id)))
  const pyramids = new Set(named(trades.map((trade) => trade.pyramid_id)))
  const account = getAccount(db, accountId)
  const settings = getGuardSettings(db, accountId)

  return {
    day,
    cards,
    settling: listSettlingCards(db, accountId, ids(trades)),
    recorded,
    recordedSettling: listSettlingCards(db, accountId, ids(recorded)),
    firstLegs: pyramids.size === 0 ? [] : listTicketedCards(db, accountId).filter((card) => card.mt5_ticket !== null && pyramids.has(card.mt5_ticket)),
    linkedPlans,
    analyses: listSettledCards(db, accountId, named([...plans, ...linkedPlans].map((plan) => plan.analysis_card_id))),
    members: listScenarioMembers(db, accountId),
    closedPlanIds: listClosuresByCards(db, ids(plans)).map((closure) => closure.card_id),
    setups: listAllSetups(db),
    instruments: listInstruments(db, accountId),
    aiSources: listAllAiSources(db),
    alerts: listCountedAlertsOfBrokerDay(db, accountId, day), // a voided alert is counted nowhere (D-1008)
    lock: getLockDay(db, accountId, day),
    settings,
    contexts: listDayContexts(db, accountId, day),
    moods: listDayMoods(db, accountId, day),
    news,
    levelMoves: movesByPosition(listLevelMoves(db, accountId, named(trades.map((trade) => trade.mt5_position_ticket)))),
    stamps: readStampInput(db, accountId, day),
    dayEnd: getDayEnd(db, accountId, day), // GREEN-3: the tab's day, as `day_moods` is keyed
    sweeps: listClosingSweepsOfCards(db, ids(plans)), // PLAN-SWEEP: what the next morning decided of these plans
    // SURVIVE-1: «سازگاری قوانین» as Settings stand at this read — open findings only, (f) is information (D-780).
    waiting: countWaitTasksDone(db, accountId, day), // WAIT-1: the waiting-list tasks done on his day (D-790)
    tips: shownTipsOf(db, accountId, day), // MENTOR-1B: «نکته‌های امروز», as shown and answered
    ...(account === null ? {} : { ruleFindings: openFindings(ruleFindings(account, settings)).map((finding) => finding.key) }),
  }
}
