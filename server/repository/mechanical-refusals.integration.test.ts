import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { drawsNothing } from '../../shared/plan-lines/input.ts'
import type { Card } from '../../shared/schemas/card.ts'
import { createApp } from '../http/app.ts'
import { INSTANT, makeAccount, makeCardOfKind, makeImage } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount, deleteAccount, updateAccount } from './accounts.ts'
import { setMovedTo } from './card-feed-place.ts'
import { createCardImage } from './card-images.ts'
import { setStarred } from './card-star.ts'
import { setTackPlace } from './card-tack.ts'
import { BY_OWNER, type WrittenBy } from './card-revisions.ts'
import { createCard, getCard, updateCard } from './cards.ts'
import { deleteDayCards } from './day-deletion.ts'
import { deleteCard, deleteCardPermanently, restoreCard } from './deleted-cards.ts'
import { MechanicalNotEditable } from './mechanical-refusals.ts'
import { setChartLines } from './plan-chart.ts'
import { withdrawPlan } from './plan-closures.ts'
import { setScenario } from './scenario-groups.ts'
import { addSimPlayer, playerOf, turnPlayer } from './sim-players.ts'
import { setCardTags } from './tags.ts'

/**
 * **A mechanical card is never his to edit** (SIM-4, the brief's "never editable as his own"; P5) — every owner write
 * that can reach a card of a twin account, walked as a table, refused with one sentence; the same write by the sync or
 * the player, and on his own account's card, goes through as before.
 */
const SYSTEM: WrittenBy = { by: 'system' }
let temp: TempDb
let his: string
let twin: string
let plan: Card
let own: Card
beforeEach(() => {
  temp = makeTempDb()
  his = createAccount(temp.db, makeAccount({ name: 'Sim', account_type: 'SIM', mt5_account_number: 10_000_001 })).id
  twin = createAccount(temp.db, makeAccount({ name: 'Mechanical · Sim', account_type: 'SIM', mt5_account_number: 10_500_001 })).id
  addSimPlayer(temp.db, 'SIM', { account_id: twin, of_account_id: his, is_on: true, switched_at: INSTANT, created_at: INSTANT })
  plan = createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.PLAN, { day: '2026-10-06', symbol: 'XAUUSD', direction: 'LONG' }), SYSTEM)
  own = createCard(temp.db, makeCardOfKind(his, CARD_KINDS.PLAN, { day: '2026-10-06', symbol: 'XAUUSD', direction: 'LONG' }), BY_OWNER)
})
afterEach(() => { temp.cleanup() })

describe('every owner write to a mechanical card is refused', () => {
  const writes: readonly [string, () => unknown][] = [
    ['a new card on the twin', () => createCard(temp.db, makeCardOfKind(twin, CARD_KINDS.NOTE, { day: '2026-10-06' }), BY_OWNER)],
    ['an edit', () => updateCard(temp.db, plan.id, { body: 'mine now' }, INSTANT, BY_OWNER)],
    ['a withdrawal', () => withdrawPlan(temp.db, plan.id, { id: crypto.randomUUID(), at: INSTANT }, BY_OWNER)],
    ['an image', () => createCardImage(temp.db, makeImage(plan.id), BY_OWNER)],
    ['tags', () => setCardTags(temp.db, plan.id, [], INSTANT)],
    ['the bin', () => deleteCard(temp.db, plan.id, INSTANT)],
    ['a restore from the bin', () => restoreCard(temp.db, plan.id)],
    ['a permanent delete', () => deleteCardPermanently(temp.db, temp.mediaRoot, plan.id)],
    ['the day\'s delete', () => deleteDayCards(temp.db, twin, '2026-10-06', [plan.id], INSTANT)],
    ['the twin account\'s form', () => updateAccount(temp.db, twin, { name: 'mine' }, INSTANT)],
    ['his star', () => setStarred(temp.db, plan.id, true)],
    ['his tack (DAY-PIN-1)', () => setTackPlace(temp.db, plan.id, 1)],
    ['his tack, let go', () => setTackPlace(temp.db, plan.id, null)],
    ['his move in the day\'s list (FEED-MOVE-1)', () => setMovedTo(temp.db, plan.id, { at: '2026-10-06T08:00:00.000Z', index: 2.5 })],
    ['his move, taken back', () => setMovedTo(temp.db, plan.id, null)],
    ['his chart lines (UX-11 item 3)', () => setChartLines(temp.db, plan.id, { entry: false, stop: true, target: true }, drawsNothing, '2026-10-06T08:00:00.000Z')],
    ['an either/or with his plan', () => setScenario(temp.db, own.id, plan.id, { newId: () => crypto.randomUUID(), at: INSTANT })],
  ]
  it.each(writes)('%s', (_name, write) => {
    expect(write).toThrow(MechanicalNotEditable)
    expect(getCard(temp.db, plan.id)).toEqual(plan) // untouched
  })

  it('answers a refusal on the route, in its sentence', async () => {
    const app = createApp({ db: temp.db, mediaRoot: temp.mediaRoot, dataRoot: temp.dataRoot, backupsRoot: temp.backupsRoot })
    const answer = await app.request(`/api/cards/${plan.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ body: 'mine' }) })
    expect(answer.status).toBe(400)
    expect(await answer.json()).toEqual({ error: expect.stringMatching(/mechanical card/) as unknown })
  })
})

describe('his account deleted', () => {
  it('the twin stays the player\'s — marked, its cards still refused to him — and plays for nobody', () => {
    deleteAccount(temp.db, temp.mediaRoot, his)
    expect(playerOf(temp.db, twin)).toMatchObject({ of_account_id: null })
    expect(() => updateCard(temp.db, plan.id, { body: 'mine' }, INSTANT, BY_OWNER)).toThrow(MechanicalNotEditable)
    expect(() => turnPlayer(temp.db, 'SIM', twin, true, INSTANT)).toThrow(/plays by nobody/)
  })
})

describe('what still writes', () => {
  it('the sync and the player write the twin\'s cards; his own cards take his writes as before', () => {
    expect(updateCard(temp.db, plan.id, { body: 'sync' }, INSTANT, { by: 'sync' })?.body).toBe('sync')
    expect(updateCard(temp.db, own.id, { body: 'mine' }, INSTANT, BY_OWNER)?.body).toBe('mine')
    expect(deleteCard(temp.db, own.id, INSTANT)).toBe(0)
  })
})
