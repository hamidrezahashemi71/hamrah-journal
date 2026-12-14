import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { Card } from '../../shared/schemas/card.ts'
import { makeAccount, makeCardOfKind, makeResultCard, makeTradeCard } from '../test-support/fixtures.ts'
import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { linkTradeToPlan } from './card-link.ts'
import { createCard, updateCard } from './cards.ts'
import { BY_OWNER } from './card-revisions.ts'
import { deleteCard, restoreCard } from './deleted-cards.ts'
import { listNamedAfterClose } from './setup-history.ts'
import { createSetup } from './setups.ts'

/**
 * **Whose play was named after the close, read from a real history** (SETUP-BULK-1, D-1187) — every card and every play
 * written by the writers themselves, so the revisions are the ones his journal would hold. The rule's own cases are
 * `shared/plays/named-at.test.ts`'s; here is what the read must bring it: live cards, live exits, every card's history.
 *
 * Red-proofs, against this file alone: the exits read in every bin state (a binned result still closed its trade); the
 * histories read of live cards only (a binned plan said nothing).
 */
const DAY = '2026-11-26'
const at = (time: string): string => `${DAY}T${time}:00+03:30`
const PLAY = 'play-1'
const OTHER = 'play-2'

let temp: TempDb
let accountId: string
let sort = 0
beforeEach(() => {
  temp = makeTempDb()
  sort = 0
  accountId = createAccount(temp.db, makeAccount({ name: 'Play history' })).id
  for (const [id, name] of [[PLAY, 'BREAK'], [OTHER, 'FADE']] as const) {
    createSetup(temp.db, id, { name, version: '1.0', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, checklist: [] }, at('07:00'))
  }
})
afterEach(() => { temp.cleanup() })

const written = (time: string, over: Partial<Card> = {}): Partial<Card> => ({ day: DAY, occurred_at: at(time), created_at: at(time), updated_at: at(time), sort_index: ++sort, ...over })
const trade = (time: string, over: Partial<Card> = {}): Card => createCard(temp.db, makeTradeCard(accountId, written(time, over)), BY_OWNER)
const close = (of: Card, time: string): Card => createCard(temp.db, makeResultCard(accountId, written(time, { settles_card_id: of.id, loss_minor: 942 })), { by: 'sync' })
const plan = (time: string, over: Partial<Card> = {}): Card => createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, written(time, over)), BY_OWNER)
const name = (card: Card, play: string | null, time: string): Card => updateCard(temp.db, card.id, { setup_id: play }, at(time), BY_OWNER) as Card
const marked = (): string[] => [...listNamedAfterClose(temp.db, accountId)].sort()

describe('the account’s trades whose play was named after they closed', () => {
  it('reads each trade’s own history: named at its entry, before its close, after it, and never', () => {
    const atEntry = trade('10:00', { setup_id: PLAY })
    const during = trade('10:01')
    const after = trade('10:02')
    const changed = trade('10:03', { setup_id: OTHER })
    const never = trade('10:04')
    name(during, PLAY, '10:20')
    updateCard(temp.db, during.id, { body: 'held through the pullback' }, at('10:30'), BY_OWNER) // another field's change is no play
    for (const card of [atEntry, during, after, changed, never]) close(card, '10:40')
    expect(marked()).toEqual([])
    name(after, PLAY, '11:00')
    name(changed, PLAY, '11:00')
    expect(marked()).toEqual([after.id, changed.id].sort())
    name(changed, OTHER, '11:30') // put back by hand: the play it had at its close
    expect(marked()).toEqual([after.id])
  })

  it('follows the live exits alone: a result in the bin opens the trade again, and brought back it marks it again', () => {
    const card = trade('10:00')
    const result = close(card, '10:40')
    name(card, PLAY, '11:00')
    expect(marked()).toEqual([card.id])
    deleteCard(temp.db, result.id, at('11:10'))
    expect(marked()).toEqual([])
    restoreCard(temp.db, result.id)
    expect(marked()).toEqual([card.id])
  })

  it('reads the plan the trade is linked to now, in the bin too: it held the play before the close', () => {
    const told = plan('09:30', { setup_id: PLAY })
    const card = trade('10:00')
    close(card, '10:40')
    linkTradeToPlan(temp.db, card.id, told.id, at('11:00'), BY_OWNER) // gives the trade the plan's play, after the close
    expect(marked()).toEqual([])
    deleteCard(temp.db, told.id, at('11:10'))
    expect(marked()).toEqual([])
    name(card, OTHER, '11:20')
    expect(marked()).toEqual([card.id])
  })

  it('judges a pyramid’s later leg by its leg 1, filed on another day, and never reads another account’s cards', () => {
    const leg1 = trade('10:00', { mt5_ticket: 'DEAL:1', pyramid_id: 'DEAL:1', leg_index: 1, day: '2026-11-25' })
    const leg2 = trade('10:10', { mt5_ticket: 'DEAL:2', pyramid_id: 'DEAL:1', leg_index: 2 })
    close(leg1, '10:40')
    close(leg2, '11:40')
    name(leg1, PLAY, '11:00')
    expect(marked()).toEqual([leg1.id, leg2.id].sort())
    const other = createAccount(temp.db, makeAccount({ name: 'Another' })).id
    expect([...listNamedAfterClose(temp.db, other)]).toEqual([])
  })
})
