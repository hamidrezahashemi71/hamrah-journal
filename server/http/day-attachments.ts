import { getCardKind } from '../../shared/card-kinds/index.ts'
import { closedParts } from '../../shared/closed-part.ts'
import { exitSlippages } from '../../shared/exit-slippage.ts'
import { movesByPosition } from '../../shared/level-moves/timeline.ts'
import { mistakeProposals } from '../../shared/mistakes/index.ts'
import { planOfferOf, type CardPlanOffer } from '../../shared/plan-build/offer.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { brokerDayOfTab, dayWatchView, type DayWatchView } from '../../shared/watch/view.ts'
import type { Db } from '../db/connection.ts'
import { answersSavedAs, type AnswerToBuild } from '../repository/ai-threads.ts'
import { listAlertsNaming } from '../repository/alert-events.ts'
import { listImagesByCards } from '../repository/card-images.ts'
import { countRevisionsByCards } from '../repository/card-revisions.ts'
import { getContextProposal } from '../repository/context-proposals.ts'
import { firstWatchedDay, getDayWatch } from '../repository/day-watch.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listLevelMoves } from '../repository/level-moves.ts'
import { listClosuresByCards } from '../repository/plan-closures.ts'
import { listSettledCards, listSettlingCards } from '../repository/settling-cards.ts'
import { listTagIdsByCards, listTags } from '../repository/tags.ts'
import { listClosingSweepsOfCards } from '../repository/plan-sweeps.ts'
import { listOrdersOfPlans } from '../repository/executor-orders.ts'
import { handHoldsOf } from '../repository/plan-hand-holds.ts'
import { listPlanConditionsOfPlans } from '../repository/plan-condition-events.ts'
import { breakoutsOfCards } from '../repository/breakout-snapshots.ts'
import { reconciliationsOfTrades } from '../repository/signal-reconciliations.ts'
import { contextAnswersOfCards } from '../repository/trade-context.ts'
import { prepCardsOf } from '../prep/attachment.ts'
import { liveEventsOf } from './live-events.ts'
import { suspectsOfDay } from './mistake-suspects-input.ts'
import { readStampInput, stampsOfDay } from './trade-stamps-input.ts'
import { afterResultsOfDay } from './after-result-read.ts'
import { isTrade } from '../domain/day-review/input.ts'

/**
 * **What rides along with a day's cards** — one query each for the whole day, never one per card (an N+1 that grows
 * with the day, and the app has no cache to absorb it, D-036).
 *
 * - `images`: every card's images, keyed by card id.
 * - `closures`: the plans closed by MetaTrader's order state or withdrawn by him (23B-5).
 * - `settlements`: for each card of the day that other cards settle, those cards — **from any day** — keyed by the
 *   settled card's id (UX-2, D-382). A card nothing settles has no key.
 * - `mistake_proposals`: the mistake tags a live-guard alert offers on the day's trades (session 6) — derived here from
 *   the alerts that name each card's position, **on any day**, and stored nowhere. He applies one by a click, or not.
 * - `mistake_suspects`: the mistake tags a closed trade's own stored facts suggest — a fill far past its plan's level, an
 *   exit before the move its plan then made, a stop moved away (SMB7-A, D-927) — derived here and stored nowhere; one
 *   press writes the tag, and nothing else does.
 *
 * - `exit_slippage`: the slippage of every card on screen that settles another and was a stop or a target fill
 *   (EXIT-PRICE part 1, D-462) — the day's own, and the ones in `settlements` — keyed by the settling card's id,
 *   derived here from stored facts and stored nowhere. The card it settles may be on another day: one more query.
 * - `closed_parts`: "1.65 of 3.30" for every card on screen that closed only a part of the trade it settles (UX-5,
 *   D-498) — the same cards and the same parents as the slippage, keyed the same way, and stored nowhere either.
 * - `level_moves`: each position's stored stop and target moves (STOP-HIST-1, D-571), keyed by its ticket, in time
 *   order — what the #trade card draws under its stop, open or closed.
 * - `tags` and `tag_list`: each card's own tags as ids in his order, and the account's every tag, archived ones too —
 *   a chip on a card needs an archived tag's name and colour, the picker and the filter its active ones (FIELD-1D, D-593).
 * - `revision_counts`: how many saves changed each card after its creation — the «تاریخچهٔ ویرایش (N)» a card shows; a
 *   card with none has no key, and shows nothing (FIELD-1E, D-606). The history itself is read when opened.
 * - `plan_offers`: what each saved #analysis offers «ساخت #plan» — its answer's scenario or zones and the answer's id
 *   (PLAN-3, D-839), keyed by card id; a card typed by hand has no key.
 * - `trade_stamps`: what stood behind each of the day's trades when he took it — plan age, the gap since a loss, its
 *   number in the broker's day, the session, his mood (GREEN-1, D-653) — keyed by card id, and stored nowhere.
 * - `plan_conditions`: the rules of the day's plans that fired, whatever day each fired on (SIG-A engine, D-860) — one
 *   calm line each on the plan's card.
 * - `live_events`: what each #live of the day was born from — its trade's revision (LIVE-1, `live-events.ts`).
 * - `context_answers`: each trade's five context answers, written once after it opened (SMB7-B, D-935) — the card's
 *   one quiet line; a trade with none was never asked, and the card offers the questions only while it is open.
 * - `prep`: under each card «پرپ خودکار 09:30» a run made, SIG-A's row and the cross-check, the four levels with the
 *   side each plan would take, his «تأیید پرپ» and the day fact (PREP-1, D-940) — derived here, stored only as the run.
 * - `after_result`: each closing result of the day and his three answers at it — the mood after it, «طبق پلن؟», what
 *   brought him in (HOUG-1, D-1024) — the line under the result; read from the same window as the stamps, once.
 *
 * Lifted out of `app.ts` with UX-2, which would have grown it past its ceiling (`shared/file-length.test.ts`).
 */
export function dayAttachments(db: Db, accountId: string, dayCards: readonly Card[]) {
  const ids = dayCards.map((card) => card.id)
  const settling = listSettlingCards(db, accountId, ids)
  const settlements: Record<string, Card[]> = {}
  for (const card of settling) {
    if (card.settles_card_id !== null) (settlements[card.settles_card_id] ??= []).push(card)
  }
  const positions = dayCards.flatMap((card) => (card.mt5_position_ticket === null ? [] : [card.mt5_position_ticket]))
  const mistake_proposals = mistakeProposals(dayCards, listAlertsNaming(db, accountId, positions))

  // What the day's own cards settle and the day does not hold: read once, by id.
  const elsewhere = dayCards.flatMap((card) => (card.settles_card_id === null || ids.includes(card.settles_card_id) ? [] : [card.settles_card_id]))
  const settled = [...dayCards, ...listSettledCards(db, accountId, [...new Set(elsewhere)])]
  const exit_slippage = exitSlippages([...dayCards, ...settling], settled, listInstruments(db, accountId))

  const closed_parts = closedParts([...dayCards, ...settling], settled)

  // Each position's stop and target moves (STOP-HIST-1), keyed by its ticket — the card draws them, open or closed.
  const level_moves = movesByPosition(listLevelMoves(db, accountId, positions))

  const tags = listTagIdsByCards(db, ids)
  // The trades' window, read once for the stamps and the questions after a result (GREEN-1, HOUG-1).
  const [first] = dayCards
  const window = first !== undefined && dayCards.some((card) => isTrade(card) || card.settles_card_id !== null) ? readStampInput(db, accountId, first.day) : null
  return { images: listImagesByCards(db, ids), closures: listClosuresByCards(db, ids), settlements, mistake_proposals, exit_slippage, closed_parts, level_moves, tags, tag_list: listTags(db, accountId), revision_counts: countRevisionsByCards(db, ids), trade_stamps: window === null ? {} : stampsOfDay(db, accountId, dayCards, window),
    after_result: first === undefined || window === null ? [] : afterResultsOfDay(db, accountId, first.day, window),
    // PLAN-SWEEP: the sweep rows that closed the day's plans — the card's «خودکار … — تنظیمات» line reads its actor.
    plan_sweeps: listClosingSweepsOfCards(db, ids),
    // EXEC-1: each plan's requests to the executor, newest first — the card's status line and its «لغو سفارش».
    executor_orders: listOrdersOfPlans(db, ids),
    hand_holds: [...handHoldsOf(db, ids).values()], // UX-11A2 (0078): the plans he placed by hand — «دستی گذاشتم»’s line
    plan_conditions: listPlanConditionsOfPlans(db, ids),
    live_events: liveEventsOf(db, accountId, dayCards), // LIVE-1: each #live's event — what his save changed and pasted
    // BRK-1: each card's breakout snapshot, and the analysis link the journal made — one calm line each (D-873).
    breakouts: breakoutsOfCards(db, ids),
    // SIG-C: each of the day's trades taken from a shadow signal, its backtest beside it — the #trade's one line (D-889).
    reconciliations: [...reconciliationsOfTrades(db, ids).values()],
    context_answers: contextAnswersOfCards(db, ids), // SMB7-B: each trade's five answers, written once — the card's one line
    prep: prepCardsOf(db, accountId, dayCards), // PREP-1: what sits under the prep card — SIG-A beside it, the four buttons, the fact
    // PLAN-3: what each saved #analysis offers «ساخت #plan» — read from the answer it was saved from, or (UX-7 item 8)
    // from the scenario he wrote in the card itself; stored nowhere.
    plan_offers: planOffersOf(answersSavedAs(db, accountId, ids), dayCards),
    mistake_suspects: suspectsOfDay(db, accountId, dayCards, { settlements, levelMoves: level_moves, offered: mistake_proposals }) }
}

/**
 * **Was the journal watching this day?** (WATCH-1, D-955) — the day's `day_watch` row judged with its proposal and the
 * account's first watched day (`shared/watch/view.ts`): what the line under the day's date says, and day.md's section.
 * Derived on every read, stored only as the row. The tab's day becomes the row's broker day in one named step (D-631).
 */
export function dayWatchOf(db: Db, accountId: string, day: string, today: string): DayWatchView | null {
  const brokerDay = brokerDayOfTab(day)
  return dayWatchView({
    day: brokerDay, row: getDayWatch(db, accountId, brokerDay), proposal: getContextProposal(db, accountId, brokerDay) !== null, firstDay: firstWatchedDay(db, accountId), today,
  })
}

function planOffersOf(answers: readonly AnswerToBuild[], cards: readonly Card[]): Record<string, CardPlanOffer> {
  const offers: Record<string, CardPlanOffer> = {}
  for (const { card_id, message_id, answer, question } of answers) {
    const offer = planOfferOf(answer, question)
    if (card_id !== null && offer !== null) offers[card_id] = { message_id, offer }
  }
  // His own block, by the same parser (D-843) — over the answer's: saving an answer strips its block (`ai/save.ts`), so
  // a block in a card's body is one he wrote, and the latest word on it.
  for (const card of cards) {
    if (getCardKind(card.kind).scenario !== 'offered') continue
    const offer = planOfferOf(card.body, null)
    if (offer !== null) offers[card.id] = { message_id: null, offer }
  }
  return offers
}
