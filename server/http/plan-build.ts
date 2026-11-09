import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { getCardKind } from '../../shared/card-kinds/index.ts'
import { PlanBuildRequestSchema, type PlanBuildAnswer } from '../../shared/plan-build/facts.ts'
import { offerItem, planOfferOf } from '../../shared/plan-build/offer.ts'
import { readMorningPack } from '../ai/morning-bars.ts'
import type { Db } from '../db/connection.ts'
import { factsOf } from '../domain/plan-build/facts.ts'
import { prepFactsOf } from '../domain/plan-build/prep-facts.ts'
import { definitionFor } from '../../shared/instrument-definition.ts'
import { prepBeside } from '../prep/read.ts'
import { listInstruments } from '../repository/instruments.ts'
import { listPrepLevels, prepRunsOfCards } from '../repository/prep.ts'
import { getAccount } from '../repository/accounts.ts'
import { answerToBuild } from '../repository/ai-threads.ts'
import { getCard } from '../repository/cards.ts'
import type { BarsSource } from '../terminal/bars-source.ts'

/**
 * **«ساخت #plan» — the facts one press derives a whole plan from** (PLAN-3 item 2, D-836). Under «گفت‌وگو»'s routes
 * (`/api/ai/plan-build`), whose answers it reads, with the bars source the morning card already holds (D-241: never a
 * route `createApp` builds).
 *
 * Reads, writes nothing: the answer the button names, or the card holding his own scenario (this account's, from the
 * journal — never the page's copy),
 * then the bar pack at the press — closed bars only (R4), ATR(14, M5) beside it. The plan is written by the ordinary
 * card create when he saves the form; nothing here creates one (the owner's click stays, the brief's out-of-scope).
 */
export const PLAN_BUILD_PATH = '/plan-build'

/**
 * **A scenario he wrote in a saved card himself** (UX-7 item 8, D-843), read as an answer is: the card's body, from the
 * journal — this account's, not deleted, of a kind that holds one. No question row, so a morning block's zones (whose
 * symbol a question names) are never read from a card.
 */
function ownScenario(db: Db, accountId: string, cardId: string): { answer: string; question: null; card_id: string } | null {
  const card = getCard(db, cardId)
  if (card === null || card.account_id !== accountId || getCardKind(card.kind).scenario !== 'offered') return null
  return { answer: card.body, question: null, card_id: card.id }
}

/**
 * **A prep level's facts** (PREP-1, R1, R2, D-941): the run behind the prep card, from the journal — this account's —
 * its level, and the trend by his call, SIG-A's row or the indicator's. No MetaTrader read: every figure is the run's.
 */
function prepAnswer(db: Db, accountId: string, cardId: string, item: number): PlanBuildAnswer {
  const run = prepRunsOfCards(db, [cardId])[0]
  if (run === undefined || run.account_id !== accountId) return { ok: false, reason: 'NO_PREP', detail: null }
  const instrument = definitionFor(listInstruments(db, accountId), run.symbol)
  if (instrument === null) return { ok: false, reason: 'NO_SYMBOL', detail: run.symbol }
  const facts = prepFactsOf({ run, levels: listPrepLevels(db, run.id), item, trend: prepBeside(db, run).trend.trend, priceScale: instrument.price_scale })
  return facts === null ? { ok: false, reason: 'NO_PREP', detail: null } : { ok: true, facts }
}

export function planBuildRoutes(bars: BarsSource, db: Db, now: () => Date) {
  return new Hono().post('/', zValidator('json', PlanBuildRequestSchema), async (c) => {
    const request = c.req.valid('json')
    const account = getAccount(db, request.account_id)
    if (account === null) return c.json({ error: 'not found' } as const, 404)
    if ('prep_card_id' in request) return c.json<PlanBuildAnswer>(prepAnswer(db, account.id, request.prep_card_id, request.item))
    const saved = 'message_id' in request ? answerToBuild(db, account.id, request.message_id) : ownScenario(db, account.id, request.card_id)
    if (saved === null) return c.json<PlanBuildAnswer>({ ok: false, reason: 'NO_ANSWER', detail: null })
    const offer = planOfferOf(saved.answer, saved.question)
    const pick = offer === null ? null : offerItem(offer, request.item)
    if (pick === null) return c.json<PlanBuildAnswer>({ ok: false, reason: 'NO_SCENARIO', detail: null })
    const read = await readMorningPack(db, bars, account, now(), c.req.raw.signal, pick.symbol)
    if (!read.ok) return c.json<PlanBuildAnswer>({ ok: false, reason: read.reason, detail: read.detail })
    return c.json<PlanBuildAnswer>({ ok: true, facts: factsOf(pick, read.pack, saved.card_id, 'message_id' in request ? 'CLAUDE' : 'HIM') })
  })
}
