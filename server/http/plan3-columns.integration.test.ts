import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { PlanSources } from '../../shared/schemas/plan-sources.ts'
import { BY_OWNER } from '../repository/card-revisions.ts'
import { linkTradeToPlan } from '../repository/card-link.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **A built plan's grade, derivation and rules, through the card's own create and patch** (PLAN-3, 0051, D-837, D-838)
 * — written with the plan and never by a patch; a derivation whose stop is not its own formula refused; and a trade
 * taking its plan's grade once, at the link, kept when the plan is regraded afterwards.
 *
 * Red-proofs, each against this file alone: `PLAN_BUILD` taken out of the patch's omissions (the forged patch wrote
 * `plan_sources`); `inheritPlanGrade` without `trade.grade IS NULL` (a graded trade was regraded); the side check taken out of
 * `assertPlanBuildIsWhole`, and `unbuiltIfMoved` never clearing (`data-integrity-reviewer`'s MAJOR) — each turned its case red.
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
beforeEach(() => {
  temp = makeTempDb()
  app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot, now: () => new Date('2026-10-30T10:30:00+03:30') })
})
afterEach(() => { temp.cleanup() })

const send = (method: string, path: string, body: unknown) =>
  app.request(path, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })

async function account(): Promise<string> {
  const response = await send('POST', '/api/accounts', { name: 'Alpari 25K', account_type: 'DEMO', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 })
  return ((await response.json()) as { id: string }).id
}

/** A SHORT built on yesterday's high: 4176.60, a stop 1 ATR (1.50) above it, the session's high below as the target. */
const SOURCES: PlanSources = {
  symbol: 'XAUUSD', direction: 'SHORT', atr_scaled: 150, family: 'BLSH', level: { source: 'PREV_DAY_HIGH', scaled: 417_660 }, structure_scaled: 417_660,
  stop: { k_hundredths: 100, scaled: 417_810 }, target: { rule: 'NEXT_LEVEL', source: 'SESSION_HIGH', scaled: 416_500 },
  lots_hundredths: 50, grade: { rule: 'B', reason: 'RANGE' }, proposal: null,
}
const BUILT = {
  kind: 'PLAN', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 417_660, stop_price_scaled: 417_810, target_price_scaled: 416_500,
  volume_lots_hundredths: 50, risk_input_mode: 'PERCENT', risk_pct_bp: 50, grade: 'B', plan_sources: SOURCES,
  invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 417_660, at_1r_action: 'BREAKEVEN', leg2_condition: 'NONE', exit_by_minute: 1_170,
}

describe('a built plan through the create', () => {
  it('keeps the grade, the derivation and the five rules exactly as sent', async () => {
    const id = await account()
    const created = await send('POST', '/api/cards', { account_id: id, ...BUILT })
    expect(created.status, await created.clone().text()).toBe(201)
    const card = getCard(temp.db, ((await created.json()) as { id: string }).id)
    expect(card).toMatchObject({ grade: 'B', plan_sources: SOURCES, invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 417_660, at_1r_action: 'BREAKEVEN', leg2_condition: 'NONE', exit_by_minute: 1_170 })
  })

  it('refuses a derivation that does not hold together, and the rules on any other kind', async () => {
    const id = await account()
    const lie = { ...SOURCES, stop: { k_hundredths: 100, scaled: 417_900 } } // labelled «ATR×1.00» beside a stop that is not
    expect((await send('POST', '/api/cards', { account_id: id, ...BUILT, plan_sources: lie })).status).toBe(400)
    expect((await send('POST', '/api/cards', { account_id: id, ...BUILT, invalidation_level_scaled: null })).status).toBe(400)
    expect((await send('POST', '/api/cards', { account_id: id, kind: 'NOTE', at_1r_action: 'BREAKEVEN' })).status).toBe(400)
    expect((await send('POST', '/api/cards', { account_id: id, kind: 'NOTE', grade: 'A' })).status).toBe(400)
  })

  it('refuses a derivation that is not this card’s: built for the other side or symbol — and an invalidation on the winning side', async () => {
    const id = await account()
    expect((await send('POST', '/api/cards', { account_id: id, ...BUILT, plan_sources: { ...SOURCES, direction: 'LONG' } })).status).toBe(400)
    expect((await send('POST', '/api/cards', { account_id: id, ...BUILT, plan_sources: { ...SOURCES, symbol: 'US30' } })).status).toBe(400)
    // PLAN-CANCEL-1A (D-1043): the invalidation is his — away from the structure on its losing side it is «دستی», kept;
    // on the winning side of the entry it is refused (a SHORT's lies at or above its entry).
    expect((await send('POST', '/api/cards', { account_id: id, ...BUILT, invalidation_level_scaled: 417_700 })).status).toBe(201)
    expect((await send('POST', '/api/cards', { account_id: id, ...BUILT, invalidation_level_scaled: 417_600 })).status).toBe(400)
  })
})

describe('a patch', () => {
  it('may change his grade, and never the derivation or the rules', async () => {
    const id = await account()
    const plan = (await (await send('POST', '/api/cards', { account_id: id, ...BUILT })).json()) as { id: string }
    expect((await send('PATCH', `/api/cards/${plan.id}`, { grade: 'A' })).status).toBe(200)
    expect((await send('PATCH', `/api/cards/${plan.id}`, { plan_sources: { ...SOURCES, lots_hundredths: 99 } })).status).toBe(400)
    expect((await send('PATCH', `/api/cards/${plan.id}`, { exit_by_minute: 600 })).status).toBe(400)
    // …but the invalidation, his to edit since PLAN-CANCEL-1A (D-1043), in the patch like any field of his.
    expect((await send('PATCH', `/api/cards/${plan.id}`, { invalidation_level_scaled: 417_900 })).status).toBe(200)
    expect(getCard(temp.db, plan.id)).toMatchObject({ grade: 'A', plan_sources: SOURCES, exit_by_minute: 1_170, invalidation_level_scaled: 417_900 })
  })

  it('that turns a built plan to the other side clears what was derived for the old one, in the same write — his invalidation stays where it still holds', async () => {
    const id = await account()
    const plan = (await (await send('POST', '/api/cards', { account_id: id, ...BUILT })).json()) as { id: string }
    const flipped = await send('PATCH', `/api/cards/${plan.id}`, { direction: 'LONG', stop_price_scaled: 417_000, target_price_scaled: 418_500 })
    expect(flipped.status, await flipped.clone().text()).toBe(200)
    expect(getCard(temp.db, plan.id)).toMatchObject({
      direction: 'LONG', grade: 'B', plan_sources: null, at_1r_action: null, leg2_condition: null, exit_by_minute: null,
      // PLAN-CANCEL-1A (D-1043): his now, never cleared by a move — at the entry it holds for a LONG as for a SHORT.
      invalidation_kind: 'M5_CLOSE_BEYOND', invalidation_level_scaled: 417_660,
    })
  })
})

describe('the trade’s grade', () => {
  it('is its plan’s, copied once at «ثبت معامله», and not moved by a later regrade of the plan', async () => {
    const id = await account()
    const plan = (await (await send('POST', '/api/cards', { account_id: id, ...BUILT })).json()) as { id: string }
    const trade = await send('POST', '/api/cards', {
      account_id: id, kind: 'TRADE', from_plan_card_id: plan.id, symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 417_660, stop_price_scaled: 417_810, volume_lots_hundredths: 50,
    })
    expect(trade.status, await trade.clone().text()).toBe(201)
    const tradeId = ((await trade.json()) as { id: string; grade: string }).id
    expect(getCard(temp.db, tradeId)?.grade).toBe('B')
    await send('PATCH', `/api/cards/${plan.id}`, { grade: 'C' })
    expect(getCard(temp.db, tradeId)?.grade).toBe('B')
  })

  it('is never sent, and never patched: an outcome is not regraded', async () => {
    const id = await account()
    const position = { account_id: id, kind: 'TRADE', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 417_660, stop_price_scaled: 417_810, volume_lots_hundredths: 50 }
    expect((await send('POST', '/api/cards', { ...position, grade: 'A' })).status).toBe(400)
    const trade = (await (await send('POST', '/api/cards', position)).json()) as { id: string }
    const regraded = await send('PATCH', `/api/cards/${trade.id}`, { grade: 'A' })
    expect(regraded.status).toBe(400)
    expect(await regraded.text()).toContain('takes its grade from its plan')
    expect(getCard(temp.db, trade.id)?.grade).toBeNull()
  })

  it('is taken by a trade linked afterwards, and never over a grade it already has', async () => {
    const id = await account()
    const plan = (await (await send('POST', '/api/cards', { account_id: id, ...BUILT })).json()) as { id: string }
    const position = { account_id: id, kind: 'TRADE', symbol: 'XAUUSD', direction: 'SHORT', entry_price_scaled: 417_660, stop_price_scaled: 417_810, volume_lots_hundredths: 50 }
    const blank = (await (await send('POST', '/api/cards', position)).json()) as { id: string }
    // One graded before, as a restore writes it: the copy's own condition keeps it.
    const graded = createCard(temp.db, makeTradeCard(id, { grade: 'A' }), BY_OWNER)
    linkTradeToPlan(temp.db, blank.id, plan.id, '2026-10-30T11:00:00+03:30', BY_OWNER)
    linkTradeToPlan(temp.db, graded.id, plan.id, '2026-10-30T11:00:00+03:30', BY_OWNER)
    expect([getCard(temp.db, blank.id)?.grade, getCard(temp.db, graded.id)?.grade]).toEqual(['B', 'A'])
  })
})
