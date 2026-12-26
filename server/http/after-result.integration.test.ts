import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { AfterResultFact, PendingResults } from '../../shared/schemas/after-result.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createAccount } from '../repository/accounts.ts'
import { listRevisions } from '../repository/card-revisions.ts'
import { createCard, getCard } from '../repository/cards.ts'
import { addDayMood } from '../repository/day-moods.ts'
import { makeAccount, makeCard, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createApp } from './app.ts'

/**
 * **The questions after a result over http** (HOUG-1 items 1 + 6, D-1024): today's closing results — the last part of a
 * split close, never the first — each asking only what is missing; «طبق پلن؟» into the blank only, with its revision;
 * the trigger once; the refusals; none asked in the simulator.
 *
 * Red-proofs, each against this file alone: `plan_adherence IS NULL` dropped from `answerAdherence` (the second answer
 * replaced the first); `ON CONFLICT (card_id) DO NOTHING` dropped from `recordEntryTrigger` (the second press was no
 * 409); the ticket rule dropped from `afterResultRefusal` (the typed trade took an answer); `withAllLegs` returning its
 * trades alone (the pyramid opened days before was asked at its first part, and on leg 2).
 */
let temp: TempDb
let app: ReturnType<typeof createApp>
let ids: number
const DAY = '2026-11-19'
const NOW = new Date(`${DAY}T10:15:00+03:30`)

beforeEach(() => {
  temp = makeTempDb()
  ids = 0
  app = createApp({
    db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot,
    now: () => NOW,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`,
  })
})
afterEach(() => { temp.cleanup() })

const send = (method: string, url: string, body?: unknown) =>
  app.request(url, { method, ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) })

async function account(): Promise<string> {
  const response = await send('POST', '/api/accounts', { name: 'Alpari-25K', account_type: 'PROP', broker: 'Alpari', opened_on: '2026-10-01', initial_balance_minor: 2_500_000 })
  expect(response.status, await response.clone().text()).toBe(201)
  return ((await response.json()) as { id: string }).id
}
/** The simulator makes its own account (the route refuses the type), so the test does as it does. */
const simAccount = (): string => createAccount(temp.db, makeAccount({ name: 'شبیه‌ساز', account_type: 'SIM' })).id

let sort = 0
const synced = (card: Card): Card => createCard(temp.db, { ...card, sort_index: ++sort }, { by: 'sync' })
const trade = (accountId: string, overrides: Partial<Card> = {}): Card =>
  synced(makeTradeCard(accountId, { day: DAY, occurred_at: `${DAY}T09:30:00+03:30`, mt5_ticket: 'DEAL:7001', volume_lots_hundredths: 330, ...overrides }))
const close = (accountId: string, settles: string, time: string, volume: number): Card =>
  synced(makeResultCard(accountId, {
    day: DAY, occurred_at: `${DAY}T${time}:00+03:30`, mt5_ticket: `DEAL:${String(8000 + sort)}`, settles_card_id: settles, closed_volume_lots_hundredths: volume, loss_minor: 3100, profit_minor: 0,
  }))

const pending = async (accountId: string): Promise<PendingResults> => (await (await send('GET', `/api/after-result/accounts/${accountId}/pending`)).json()) as PendingResults
const asked = (results: PendingResults): [string, string][] => results.results.map((fact) => [fact.result_card_id, fact.trade_card_id])

describe('today’s closing results', () => {
  it('are the last part of a split close, never the first — each asking only what is missing', async () => {
    const accountId = await account()
    const position = trade(accountId)
    close(accountId, position.id, '10:00', 165)
    const last = close(accountId, position.id, '10:10', 165)
    const read = await pending(accountId)
    expect(read.day).toBe(DAY)
    expect(asked(read)).toEqual([[last.id, position.id]])
    expect(read.results[0]).toMatchObject({ mood: null, adherence: null, trigger: null, trigger_asked: true })

    // «حالت الان؟» answered — a day_moods row at or after the close, the row the mood's route writes (mounted with the
    // live services, so written here as it writes it).
    addDayMood(temp.db, { id: '00000000-0000-4000-8000-0000000000aa', account_id: accountId, broker_day: DAY, at: '2026-11-19T06:45:00.000Z', mood: 'TIRED', note: null })
    expect((await pending(accountId)).results[0]).toMatchObject({ mood: 'TIRED', adherence: null })

    expect((await send('POST', `/api/cards/${position.id}/adherence`, { plan_adherence: 'NO' })).status).toBe(200)
    expect((await send('POST', `/api/cards/${position.id}/entry-trigger`, { entry_trigger: 'RECOVER_LOSS' })).status).toBe(201)
    expect(asked(await pending(accountId))).toEqual([])

    const day = (await (await send('GET', `/api/accounts/${accountId}/days/${DAY}`)).json()) as { after_result: AfterResultFact[] }
    expect(day.after_result).toEqual([expect.objectContaining({ result_card_id: last.id, mood: 'TIRED', adherence: 'NO', trigger: 'RECOVER_LOSS' })])
  })

  it('are none in the simulator (his D4)', async () => {
    const accountId = simAccount()
    close(accountId, trade(accountId).id, '10:00', 330)
    expect(asked(await pending(accountId))).toEqual([])
  })
})

describe('a pyramid opened days before its closes (data-integrity-reviewer’s M1) — judged whole, asked on leg 1', () => {
  const EARLIER = '2026-11-13'
  const legs = (accountId: string): [Card, Card] => [
    trade(accountId, { day: EARLIER, occurred_at: `${EARLIER}T10:00:00+03:30`, mt5_ticket: 'DEAL:7101', pyramid_id: 'DEAL:7101', leg_index: 1, volume_lots_hundredths: 100 }),
    trade(accountId, { day: EARLIER, occurred_at: `${EARLIER}T10:30:00+03:30`, mt5_ticket: 'DEAL:7102', pyramid_id: 'DEAL:7101', leg_index: 2, volume_lots_hundredths: 100 }),
  ]

  it('netting: both closes settle leg 1 — the second is the closing one, never the first', async () => {
    const accountId = await account()
    const [leg1] = legs(accountId)
    close(accountId, leg1.id, '10:00', 100)
    const last = close(accountId, leg1.id, '10:10', 100)
    expect(asked(await pending(accountId))).toEqual([[last.id, leg1.id]])
  })

  it('hedging: leg 1 closed on its own day, leg 2 today — asked today, on leg 1', async () => {
    const accountId = await account()
    const [leg1, leg2] = legs(accountId)
    synced(makeResultCard(accountId, {
      day: EARLIER, occurred_at: `${EARLIER}T15:00:00+03:30`, mt5_ticket: 'DEAL:8999', settles_card_id: leg1.id, closed_volume_lots_hundredths: 100, profit_minor: 0, loss_minor: 3100,
    }))
    const last = close(accountId, leg2.id, '10:00', 100)
    expect(asked(await pending(accountId))).toEqual([[last.id, leg1.id]])
  })

  it('hedging: leg 2 closed today while leg 1 is still open — nothing is asked', async () => {
    const accountId = await account()
    const [, leg2] = legs(accountId)
    close(accountId, leg2.id, '10:00', 100)
    expect(asked(await pending(accountId))).toEqual([])
  })

  /** UX-12 item 8 (D-1094) replaced HOUG-1's "answered on leg 1": a later leg takes its own answer — «جدا پاسخ می‌دهم». */
  it('takes an answer on a later leg alone, leaving leg 1 blank', async () => {
    const accountId = await account()
    const [leg1, leg2] = legs(accountId)
    expect((await send('POST', `/api/cards/${leg2.id}/adherence`, { plan_adherence: 'NO' })).status).toBe(200)
    expect((await send('POST', `/api/cards/${leg2.id}/entry-trigger`, { entry_trigger: 'BOREDOM' })).status).toBe(201)
    expect([getCard(temp.db, leg1.id)?.plan_adherence, getCard(temp.db, leg2.id)?.plan_adherence]).toEqual([null, 'NO'])
  })
})

/**
 * **Trades that close together are answered once — and every one of them gets the answer** (UX-12 item 8, his note
 * #N-86QQX item 12, screenshot 8; D-1094). His 2026-11-23: one plan's two targets, legs 1 (0.08) and 2 (0.09) of one
 * pyramid, closed five seconds apart; the dialog asked once and wrote leg 1 alone, so leg 2 read «طبق پلن؟ —» — never
 * asked and never written. Red-proofs, each against this file alone: `together` ignored by the write (leg 2 blank); the
 * group judged after the first write (a refused card left leg 1 written); `missingOf` reading leg 1 only (leg 2's blank
 * never asked).
 */
describe('trades that closed together (UX-12 item 8)', () => {
  function twoTargets(accountId: string): { plan: Card; leg1: Card; leg2: Card; last: Card } {
    const plan = synced(makeCard(accountId, { kind: 'PLAN', day: DAY }))
    const leg1 = trade(accountId, { mt5_ticket: 'DEAL:7301', pyramid_id: 'DEAL:7301', leg_index: 1, volume_lots_hundredths: 8, from_plan_card_id: plan.id })
    const leg2 = trade(accountId, { mt5_ticket: 'DEAL:7302', pyramid_id: 'DEAL:7301', leg_index: 2, volume_lots_hundredths: 9, from_plan_card_id: plan.id })
    close(accountId, leg1.id, '13:09', 8)
    const last = close(accountId, leg2.id, '13:10', 9)
    return { plan, leg1, leg2, last }
  }
  const adherenceOf = (...cards: Card[]): (string | null | undefined)[] => cards.map((card) => getCard(temp.db, card.id)?.plan_adherence)
  const triggers = (): unknown[] => temp.db.prepare('SELECT card_id, entry_trigger FROM entry_triggers ORDER BY card_id').all()

  it('reads one result naming both legs — their lots, each one’s own close — and the plan they came from', async () => {
    const accountId = await account()
    const { plan, leg1, leg2, last } = twoTargets(accountId)
    const read = await pending(accountId)
    expect(asked(read)).toEqual([[last.id, leg1.id]])
    expect(read.results[0]).toMatchObject({
      plan_card_id: plan.id,
      legs: [
        { trade_card_id: leg1.id, volume_lots_hundredths: 8, closed_at: `${DAY}T13:09:00+03:30`, adherence: null, trigger: null },
        { trade_card_id: leg2.id, volume_lots_hundredths: 9, closed_at: `${DAY}T13:10:00+03:30`, adherence: null, trigger: null },
      ],
    })
  })

  /**
   * PLAN-PARTS-2 (D-1241): a two-target plan's halves are both leg 1 of one pyramid. Red-proof, this file alone: a position taken
   * by its ticket alone (`positionKey`) — the first half's close asked while the second was still open.
   */
  it('asks once for a two-target plan’s halves, when the second has closed too, and one answer is written to both', async () => {
    const accountId = await account()
    const plan = synced(makeCard(accountId, { kind: 'PLAN', symbol: 'XAUUSD', direction: 'LONG', day: DAY, entry_price_scaled: 415_000, stop_price_scaled: 414_000, target_price_scaled: 416_000, volume_lots_hundredths: 17, target2_price_scaled: 418_000, part1_lots_hundredths: 9 }))
    const half = (number: number, lots: number) => trade(accountId, { mt5_ticket: `DEAL:${String(number)}`, pyramid_id: 'DEAL:7401', leg_index: 1, volume_lots_hundredths: lots, from_plan_card_id: plan.id })
    const [half1, half2] = [half(7401, 9), half(7402, 8)]
    close(accountId, half1.id, '13:09', 9)
    expect(asked(await pending(accountId)), 'the second half is still open').toEqual([])
    const last = close(accountId, half2.id, '13:40', 8)
    const read = await pending(accountId)
    expect(asked(read)).toEqual([[last.id, half1.id]])
    expect(read.results[0]).toMatchObject({ plan_card_id: plan.id, legs: [{ trade_card_id: half1.id }, { trade_card_id: half2.id }] })
    expect((await send('POST', `/api/cards/${half1.id}/adherence`, { plan_adherence: 'YES', together: [half2.id] })).status).toBe(200)
    expect(adherenceOf(half1, half2)).toEqual(['YES', 'YES'])
  })

  /** As it is, named in the queue for his ruling: a half filled after the first has closed is a position of its own. */
  it('a half that filled after the first had closed is asked at its own close — two results of one plan, which take one answer together', async () => {
    const accountId = await account()
    const plan = synced(makeCard(accountId, { kind: 'PLAN', day: DAY }))
    const half = (number: number) => trade(accountId, { mt5_ticket: `DEAL:${String(number)}`, pyramid_id: `DEAL:${String(number)}`, leg_index: 1, volume_lots_hundredths: 9, from_plan_card_id: plan.id })
    const half1 = half(7411)
    const first = close(accountId, half1.id, '13:09', 9)
    expect(asked(await pending(accountId))).toEqual([[first.id, half1.id]])
    const half2 = half(7412)
    const last = close(accountId, half2.id, '13:40', 9)
    expect(asked(await pending(accountId))).toEqual([[first.id, half1.id], [last.id, half2.id]])
    expect((await send('POST', `/api/cards/${half1.id}/adherence`, { plan_adherence: 'YES', together: [half2.id] })).status).toBe(200)
    expect(adherenceOf(half1, half2)).toEqual(['YES', 'YES'])
  })

  it('writes each answer to both legs at once — one revision each — and then asks nothing', async () => {
    const accountId = await account()
    const { leg1, leg2 } = twoTargets(accountId)
    const counted = (): number[] => [listRevisions(temp.db, leg1.id).length, listRevisions(temp.db, leg2.id).length]
    const [before1 = 0, before2 = 0] = counted()
    addDayMood(temp.db, { id: '00000000-0000-4000-8000-0000000000ab', account_id: accountId, broker_day: DAY, at: '2026-11-19T09:45:00.000Z', mood: 'CALM', note: null })

    expect((await send('POST', `/api/cards/${leg1.id}/adherence`, { plan_adherence: 'YES', together: [leg2.id] })).status).toBe(200)
    expect(adherenceOf(leg1, leg2)).toEqual(['YES', 'YES'])
    expect(counted()).toEqual([before1 + 1, before2 + 1])

    expect((await send('POST', `/api/cards/${leg1.id}/entry-trigger`, { entry_trigger: 'CLEAR_SETUP', together: [leg2.id] })).status).toBe(201)
    expect(triggers()).toEqual([leg1.id, leg2.id].sort().map((card_id) => ({ card_id, entry_trigger: 'CLEAR_SETUP' })))
    expect(asked(await pending(accountId))).toEqual([])
  })

  it('asks again while one leg is still blank — the form answered leg 1 only — and fills the blank alone', async () => {
    const accountId = await account()
    const { leg1, leg2, last } = twoTargets(accountId)
    // Everything else answered, so only leg 2's blank «طبق پلن؟» can keep the result asked.
    addDayMood(temp.db, { id: '00000000-0000-4000-8000-0000000000ac', account_id: accountId, broker_day: DAY, at: '2026-11-19T09:45:00.000Z', mood: 'CALM', note: null })
    expect((await send('POST', `/api/cards/${leg1.id}/entry-trigger`, { entry_trigger: 'CLEAR_SETUP', together: [leg2.id] })).status).toBe(201)
    temp.db.prepare('UPDATE cards SET plan_adherence = ? WHERE id = ?').run('PARTLY', leg1.id)
    const read = await pending(accountId)
    expect(asked(read)).toEqual([[last.id, leg1.id]])
    expect(read.results[0]?.adherence).toBe('PARTLY') // the line under the result still says leg 1's answer

    expect((await send('POST', `/api/cards/${leg1.id}/adherence`, { plan_adherence: 'YES', together: [leg2.id] })).status).toBe(200)
    expect(adherenceOf(leg1, leg2)).toEqual(['PARTLY', 'YES'])
    expect((await send('POST', `/api/cards/${leg1.id}/adherence`, { plan_adherence: 'NO', together: [leg2.id] })).status).toBe(409)
    expect(adherenceOf(leg1, leg2)).toEqual(['PARTLY', 'YES'])
  })

  it('writes nothing at all when any one of them is refused — a typed trade, another account’s, one not in the journal', async () => {
    const accountId = await account()
    const { leg1, leg2 } = twoTargets(accountId)
    const typed = trade(accountId, { mt5_ticket: null, mt5_position_ticket: null })
    const elsewhere = trade(createAccount(temp.db, makeAccount({ name: 'Another account' })).id, { mt5_ticket: 'DEAL:7399' })
    const revisions = listRevisions(temp.db, leg1.id).length
    for (const third of [typed.id, elsewhere.id, '00000000-0000-4000-8000-999999999998']) {
      expect((await send('POST', `/api/cards/${leg1.id}/adherence`, { plan_adherence: 'YES', together: [leg2.id, third] })).status).toBe(400)
      expect((await send('POST', `/api/cards/${leg1.id}/entry-trigger`, { entry_trigger: 'BOREDOM', together: [leg2.id, third] })).status).toBe(400)
    }
    expect(adherenceOf(leg1, leg2)).toEqual([null, null])
    expect(listRevisions(temp.db, leg1.id)).toHaveLength(revisions)
    expect(triggers()).toEqual([])
  })

  it('takes twenty in all — nineteen beside the path’s card — refuses a twentieth other, and the path’s card missing is a 404', async () => {
    const accountId = await account()
    const { leg1 } = twoTargets(accountId)
    const others = (count: number): string[] => Array.from({ length: count }, (_, index) => `00000000-0000-4000-8000-${String(900_000_000_000 + index)}`)
    // Nineteen pass the body, and are judged: none is in the journal. Twenty never pass the body.
    const nineteen = await send('POST', `/api/cards/${leg1.id}/adherence`, { plan_adherence: 'YES', together: others(19) })
    expect([nineteen.status, await nineteen.json()]).toEqual([400, { error: 'a trade answered together is not in the journal' }])
    const twenty = await send('POST', `/api/cards/${leg1.id}/adherence`, { plan_adherence: 'YES', together: others(20) })
    expect(twenty.status).toBe(400)
    expect(await twenty.text()).not.toContain('not in the journal')
    expect((await send('POST', '/api/cards/00000000-0000-4000-8000-999999999997/adherence', { plan_adherence: 'YES', together: [leg1.id] })).status).toBe(404)
    expect(adherenceOf(leg1)).toEqual([null])
  })

  it('refuses a trade of another plan and another position — never trusted to the page — writing nothing', async () => {
    const accountId = await account()
    const { leg1, leg2 } = twoTargets(accountId)
    const stranger = trade(accountId, { mt5_ticket: 'DEAL:7398' })
    for (const [url, body] of [[`/api/cards/${leg1.id}/adherence`, { plan_adherence: 'YES', together: [leg2.id, stranger.id] }], [`/api/cards/${leg1.id}/entry-trigger`, { entry_trigger: 'BOREDOM', together: [leg2.id, stranger.id] }]] as const) {
      const refused = await send('POST', url, body)
      expect([refused.status, await refused.json()]).toEqual([400, { error: 'trades answered together are one pyramid or one plan' }])
    }
    expect(adherenceOf(leg1, leg2, stranger)).toEqual([null, null, null])
    expect(triggers()).toEqual([])
  })

  /**
   * The page names the whole unit, leg 1 first, and the blanks are filled: a later leg from another plan and a second
   * result of leg 1's plan are joined through leg 1 — answered or not (data-integrity-reviewer's note, second round).
   */
  it('takes a whole unit — a pyramid whose later leg came from another plan, and another result of leg 1’s plan', async () => {
    const accountId = await account()
    const { plan, leg1, leg2 } = twoTargets(accountId)
    const otherPlan = synced(makeCard(accountId, { kind: 'PLAN', day: DAY }))
    temp.db.prepare('UPDATE cards SET from_plan_card_id = ?, plan_adherence = NULL WHERE id = ?').run(otherPlan.id, leg2.id)
    temp.db.prepare('UPDATE cards SET plan_adherence = ? WHERE id = ?').run('PARTLY', leg1.id)
    const second = trade(accountId, { mt5_ticket: 'DEAL:7310', from_plan_card_id: plan.id })
    // Without leg 1 the two are joined by neither: the server refuses, which is why the page names the whole unit.
    expect((await send('POST', `/api/cards/${leg2.id}/adherence`, { plan_adherence: 'YES', together: [second.id] })).status).toBe(400)
    expect((await send('POST', `/api/cards/${leg1.id}/adherence`, { plan_adherence: 'YES', together: [leg2.id, second.id] })).status).toBe(200)
    expect(adherenceOf(leg1, leg2, second)).toEqual(['PARTLY', 'YES', 'YES'])
  })

  it('replies with what the path’s card holds — its own earlier answer when only another leg’s blank was filled', async () => {
    const accountId = await account()
    const { leg1, leg2 } = twoTargets(accountId)
    temp.db.prepare('UPDATE cards SET plan_adherence = ? WHERE id = ?').run('PARTLY', leg1.id)
    const reply = await send('POST', `/api/cards/${leg1.id}/adherence`, { plan_adherence: 'YES', together: [leg2.id] })
    expect([reply.status, await reply.json()]).toEqual([200, { card_id: leg1.id, plan_adherence: 'PARTLY' }])

    expect((await send('POST', `/api/cards/${leg1.id}/entry-trigger`, { entry_trigger: 'LONG_WAIT' })).status).toBe(201)
    const second = await send('POST', `/api/cards/${leg1.id}/entry-trigger`, { entry_trigger: 'BOREDOM', together: [leg2.id] })
    expect([second.status, await second.json()]).toEqual([201, { card_id: leg1.id, account_id: accountId, entry_trigger: 'LONG_WAIT', answered_at: `${DAY}T10:15:00+03:30` }])
    expect(triggers()).toEqual([{ card_id: leg1.id, entry_trigger: 'LONG_WAIT' }, { card_id: leg2.id, entry_trigger: 'BOREDOM' }].sort((a, b) => a.card_id.localeCompare(b.card_id)))
  })
})

describe('«طبق پلن؟» from the dialog', () => {
  it('fills the blank once, with its revision — a second answer is a 409 and the first stands', async () => {
    const accountId = await account()
    const position = trade(accountId)
    const revisions = listRevisions(temp.db, position.id).length
    const first = await send('POST', `/api/cards/${position.id}/adherence`, { plan_adherence: 'PARTLY' })
    expect(first.status).toBe(200)
    expect(await first.json()).toEqual({ card_id: position.id, plan_adherence: 'PARTLY' })
    expect(listRevisions(temp.db, position.id)).toHaveLength(revisions + 1)

    const second = await send('POST', `/api/cards/${position.id}/adherence`, { plan_adherence: 'YES' })
    expect(second.status).toBe(409)
    expect(await second.json()).toEqual({ error: 'already answered' })
    expect(getCard(temp.db, position.id)?.plan_adherence).toBe('PARTLY')
    expect(listRevisions(temp.db, position.id)).toHaveLength(revisions + 1)
  })

  it('never replaces the trade form’s answer', async () => {
    const accountId = await account()
    const position = trade(accountId, { plan_adherence: 'YES' })
    expect((await send('POST', `/api/cards/${position.id}/adherence`, { plan_adherence: 'NO' })).status).toBe(409)
    expect(getCard(temp.db, position.id)?.plan_adherence).toBe('YES')
  })
})

describe('what brought him in', () => {
  it('is written once, with its moment — a second press is a 409', async () => {
    const accountId = await account()
    const position = trade(accountId)
    const first = await send('POST', `/api/cards/${position.id}/entry-trigger`, { entry_trigger: 'BOREDOM' })
    expect(first.status).toBe(201)
    expect(await first.json()).toEqual({ card_id: position.id, account_id: accountId, entry_trigger: 'BOREDOM', answered_at: `${DAY}T10:15:00+03:30` })
    expect((await send('POST', `/api/cards/${position.id}/entry-trigger`, { entry_trigger: 'CLEAR_SETUP' })).status).toBe(409)
    expect(temp.db.prepare('SELECT entry_trigger FROM entry_triggers').all()).toEqual([{ entry_trigger: 'BOREDOM' }])
  })

  it('is refused for a trade he typed, a card of another kind, a card not in the journal, or no answer', async () => {
    const accountId = await account()
    const typed = trade(accountId, { mt5_ticket: null, mt5_position_ticket: null })
    const plan = synced(makeCard(accountId, { kind: 'PLAN', day: DAY }))
    for (const [url, body] of [[`/api/cards/${typed.id}/entry-trigger`, { entry_trigger: 'BOREDOM' }], [`/api/cards/${typed.id}/adherence`, { plan_adherence: 'NO' }], [`/api/cards/${plan.id}/entry-trigger`, { entry_trigger: 'BOREDOM' }]] as const) {
      expect((await send('POST', url, body)).status).toBe(400)
    }
    expect((await send('POST', '/api/cards/00000000-0000-4000-8000-999999999999/entry-trigger', { entry_trigger: 'BOREDOM' })).status).toBe(404)
    expect((await send('POST', `/api/cards/${trade(accountId, { mt5_ticket: 'DEAL:7002' }).id}/entry-trigger`, { entry_trigger: 'BORED' })).status).toBe(400)
    expect(temp.db.prepare('SELECT COUNT(*) AS n FROM entry_triggers').get()).toEqual({ n: 0 })
  })
})
