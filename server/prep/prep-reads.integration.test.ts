import { Hono } from 'hono'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { PlanBuildAnswer } from '../../shared/plan-build/facts.ts'
import type { Card } from '../../shared/schemas/card.ts'
import type { PrepLevelRow, PrepRunRow } from '../../shared/schemas/prep.ts'
import { PLAN_BUILD_PATH, planBuildRoutes } from '../http/plan-build.ts'
import { PREP_PATH, prepRoutes } from '../http/prep-routes.ts'
import { createAccount, setAccountArchived } from '../repository/accounts.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { addContextProposal } from '../repository/context-proposals.ts'
import { addDayContext } from '../repository/day-contexts.ts'
import { addPrepRun, getPrepRun } from '../repository/prep.ts'
import { NO_BARS } from '../terminal/bars-source.ts'
import { INSTANT, makeAccount, makeCardOfKind, testId } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { prepCardsOf } from './attachment.ts'

/**
 * **What the journal reads of a prep run** (PREP-1, D-940 … D-942): his press of «تأیید پرپ» — once, his account's,
 * only on a run with its card; «ساخت #plan» on a level, from the run alone (no MetaTrader read: the bars source here
 * answers nothing); and what sits under the card — SIG-A's row only when it read the same symbol, the cross-check, the
 * sides by his call, and the day fact.
 *
 * Red-proof, against this file alone: `prepBeside` taking SIG-A's row whatever its symbol — "takes SIG-A's row only for
 * the same symbol" failed.
 */
const DAY = '2026-11-09'
const NOW = new Date('2026-11-09T07:35:00Z')
let temp: TempDb
let accountId: string
let cardId: string
let ids = 0
const newId = (): string => testId(`r${String((ids += 1))}`)

const RUN = (): PrepRunRow => ({
  id: '11111111-1111-4111-8111-111111111111', account_id: accountId, broker_day: DAY, symbol: 'XAUUSD', label: 'RANGE', ratio_bp: 4257,
  move_atr_hundredths: 801, atr5_scaled: 427, atr1_scaled: 162, m5_bars: 102, computed_at_broker: `${DAY}T09:30:00`, imported_at: INSTANT,
  source: 'indicator', card_id: cardId, confirmed_at: null,
})
const LEVELS = (runId: string): PrepLevelRow[] => [
  { run_id: runId, kind: 'PDH', price_scaled: 410_705, touches_48h: 2 }, { run_id: runId, kind: 'PDL', price_scaled: 402_589, touches_48h: 0 },
  { run_id: runId, kind: 'OR-H', price_scaled: 413_419, touches_48h: 2 }, { run_id: runId, kind: 'OR-L', price_scaled: 405_382, touches_48h: 1 },
  { run_id: runId, kind: 'RN-ABOVE', price_scaled: 410_000, touches_48h: null }, { run_id: runId, kind: 'RN-BELOW', price_scaled: 405_000, touches_48h: null },
]
const proposal = (symbol: string, label: 'UP' | 'RANGE', ratio: number) => ({
  id: newId(), account_id: accountId, broker_day: DAY, symbol, label, ratio_bp: ratio, move_atr_hundredths: 805, m5_bars: 102, computed_at: INSTANT,
})

const post = async (app: Hono, path: string, body: unknown): Promise<Response> => app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const confirmApp = (): Hono => new Hono().route(PREP_PATH, prepRoutes({ db: temp.db, now: () => NOW }))
const buildOf = async (item: number, account = accountId): Promise<PlanBuildAnswer> => {
  const response = await post(new Hono().route(PLAN_BUILD_PATH, planBuildRoutes(NO_BARS, temp.db, () => NOW)), PLAN_BUILD_PATH, { account_id: account, prep_card_id: cardId, item })
  expect(response.status).toBe(200)
  return (await response.json()) as PlanBuildAnswer
}
const aPlan = (): Card => createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { id: newId(), day: DAY }), 'as-recorded')
const prepCard = (): Card => getCard(temp.db, cardId) as Card

beforeEach(() => {
  temp = makeTempDb()
  accountId = createAccount(temp.db, makeAccount({ mt5_account_number: 53_238_766 })).id
  cardId = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.ANALYSIS, { id: newId(), day: DAY, body: 'پرپ خودکار 09:30' }), 'as-recorded').id
  addPrepRun(temp.db, RUN(), LEVELS(RUN().id))
})
afterEach(() => { temp.cleanup() })

describe('«تأیید پرپ»', () => {
  it('stamps the run once, by the server’s clock — a second press changes nothing and says so', async () => {
    const first = (await (await post(confirmApp(), `${PREP_PATH}/runs/${RUN().id}/confirm`, { account_id: accountId })).json()) as { confirmed: boolean; run: PrepRunRow }
    const stamped = getPrepRun(temp.db, RUN().id)?.confirmed_at
    expect(first.confirmed).toBe(true)
    expect(first.run.confirmed_at).toBe(stamped)
    expect(Date.parse(stamped ?? '')).toBe(NOW.getTime())
    const second = await post(confirmApp(), `${PREP_PATH}/runs/${RUN().id}/confirm`, { account_id: accountId })
    expect(await second.json()).toMatchObject({ confirmed: false, run: { confirmed_at: stamped } })
  })

  it('is refused for another account’s run, a run with no card, and an archived account’s', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'Alpari', mt5_account_number: 1 })).id
    expect((await post(confirmApp(), `${PREP_PATH}/runs/${RUN().id}/confirm`, { account_id: other })).status).toBe(404)
    addPrepRun(temp.db, { ...RUN(), id: '44444444-4444-4444-8444-444444444444', broker_day: '2026-11-06', card_id: null }, [])
    expect((await post(confirmApp(), `${PREP_PATH}/runs/44444444-4444-4444-8444-444444444444/confirm`, { account_id: accountId })).status).toBe(404)
    expect(getPrepRun(temp.db, RUN().id)?.confirmed_at).toBeNull()
    setAccountArchived(temp.db, accountId, INSTANT)
    expect((await post(confirmApp(), `${PREP_PATH}/runs/${RUN().id}/confirm`, { account_id: accountId })).status).toBe(404)
  })
})

describe('«ساخت #plan» on a prep level', () => {
  it('reads the run alone — no MetaTrader — and builds on the level with the side by rule', async () => {
    const answer = await buildOf(0)
    expect(answer).toMatchObject({ ok: true, facts: { direction: 'SHORT', entry: { source: 'PREV_DAY_HIGH', scaled: 410_705 }, after_trigger: { kind: 'PDH', play: 'PLAY_2' }, analysis_card_id: cardId } })
  })

  it('follows his call over the indicator: an UP call makes every level a long on PLAY-1', async () => {
    addDayContext(temp.db, { id: newId(), account_id: accountId, day: DAY, context: 'UP', set_at: INSTANT, note: '' })
    expect(await buildOf(2)).toMatchObject({ ok: true, facts: { direction: 'LONG', entry: { source: 'OR_HIGH' }, after_trigger: { play: 'PLAY_1' } } })
  })

  it('is refused for another account, and for an item past the four', async () => {
    const other = createAccount(temp.db, makeAccount({ name: 'Alpari', mt5_account_number: 1 })).id
    expect(await buildOf(0, other)).toEqual({ ok: false, reason: 'NO_PREP', detail: null })
    const response = await post(new Hono().route(PLAN_BUILD_PATH, planBuildRoutes(NO_BARS, temp.db, () => NOW)), PLAN_BUILD_PATH, { account_id: accountId, prep_card_id: cardId, item: 4 })
    expect(response.status).toBe(400)
  })
})

describe('under the prep card', () => {
  it('shows the four levels with their sides, no SIG-A row yet, and the day fact’s missing parts', () => {
    const view = prepCardsOf(temp.db, accountId, [prepCard()])[cardId]
    expect(view).toMatchObject({ record: null, cross: { state: 'none' }, trend: { trend: 'RANGE', from: 'INDICATOR' }, fact: { done: false, missing: ['CONFIRM', 'CONTEXT', 'PLANS'] } })
    expect(view?.levels.map((level) => [level.kind, level.side])).toEqual([['OR-H', 'SHORT'], ['PDH', 'SHORT'], ['OR-L', 'LONG'], ['PDL', 'LONG']])
  })

  it('takes SIG-A’s row only for the same symbol, and warns when the two readings differ', () => {
    addContextProposal(temp.db, proposal('US30', 'UP', 7_100))
    expect(prepCardsOf(temp.db, accountId, [prepCard()])[cardId]).toMatchObject({ record: null, cross: { state: 'none' } })
    temp.db.prepare('DELETE FROM context_proposals').run()
    addContextProposal(temp.db, proposal('XAUUSD', 'RANGE', 4_490))
    expect(prepCardsOf(temp.db, accountId, [prepCard()])[cardId]).toMatchObject({
      record: { label: 'RANGE', ratio_bp: 4_490 }, cross: { state: 'differ', delta_bp: 233, labels_differ: false }, trend: { from: 'PROPOSAL' },
    })
  })

  it('is done once he pressed, called the day and wrote a #plan', () => {
    temp.db.prepare('UPDATE prep_runs SET confirmed_at = ?').run(INSTANT)
    addDayContext(temp.db, { id: newId(), account_id: accountId, day: DAY, context: 'RANGE', set_at: INSTANT, note: '' })
    expect(prepCardsOf(temp.db, accountId, [prepCard()])[cardId]?.fact).toEqual({ done: false, missing: ['PLANS'] })
    expect(prepCardsOf(temp.db, accountId, [prepCard(), aPlan()])[cardId]?.fact).toEqual({ done: true })
  })
})
