import { zValidator } from '@hono/zod-validator'
import { Hono } from 'hono'

import { PlanBuildRequestSchema, type PlanBuildAnswer } from '../../shared/plan-build/facts.ts'
import { offerItem, planOfferOf } from '../../shared/plan-build/offer.ts'
import { readMorningPack } from '../ai/morning-bars.ts'
import type { Db } from '../db/connection.ts'
import { factsOf } from '../domain/plan-build/facts.ts'
import { getAccount } from '../repository/accounts.ts'
import { answerToBuild } from '../repository/ai-threads.ts'
import type { BarsSource } from '../terminal/bars-source.ts'

/**
 * **«ساخت #plan» — the facts one press derives a whole plan from** (PLAN-3 item 2, D-836). Under «گفت‌وگو»'s routes
 * (`/api/ai/plan-build`), whose answers it reads, with the bars source the morning card already holds (D-241: never a
 * route `createApp` builds).
 *
 * Reads, writes nothing: the answer the button names (this account's, from the journal — never the page's copy),
 * then the bar pack at the press — closed bars only (R4), ATR(14, M5) beside it. The plan is written by the ordinary
 * card create when he saves the form; nothing here creates one (the owner's click stays, the brief's out-of-scope).
 */
export const PLAN_BUILD_PATH = '/plan-build'

export function planBuildRoutes(bars: BarsSource, db: Db, now: () => Date) {
  return new Hono().post('/', zValidator('json', PlanBuildRequestSchema), async (c) => {
    const request = c.req.valid('json')
    const account = getAccount(db, request.account_id)
    if (account === null) return c.json({ error: 'not found' } as const, 404)
    const saved = answerToBuild(db, account.id, request.message_id)
    if (saved === null) return c.json<PlanBuildAnswer>({ ok: false, reason: 'NO_ANSWER', detail: null })
    const offer = planOfferOf(saved.answer, saved.question)
    const pick = offer === null ? null : offerItem(offer, request.item)
    if (pick === null) return c.json<PlanBuildAnswer>({ ok: false, reason: 'NO_SCENARIO', detail: null })
    const read = await readMorningPack(db, bars, account, now(), c.req.raw.signal, pick.symbol)
    if (!read.ok) return c.json<PlanBuildAnswer>({ ok: false, reason: read.reason, detail: read.detail })
    return c.json<PlanBuildAnswer>({ ok: true, facts: factsOf(pick, read.pack, saved.card_id) })
  })
}
