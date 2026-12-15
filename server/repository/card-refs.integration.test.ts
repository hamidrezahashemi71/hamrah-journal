import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import type { Account } from '../../shared/schemas/account.ts'
import { makeAccount, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { BY_OWNER } from './card-revisions.ts'
import { createCard } from './cards.ts'
import { positionRefsOf, refsOfCards } from './card-refs.ts'

/**
 * **Cards by their refs, for the market snapshot** (SCAN-1 commit 4, D-1194): live cards only, of this account only; a
 * position's #trade by its ticket — the FIRST leg when a pyramid's legs share it, whatever their moments — and its plan.
 */
let temp: TempDb
let account: Account
beforeEach(() => {
  temp = makeTempDb()
  account = createAccount(temp.db, makeAccount())
})
afterEach(() => { temp.cleanup() })

const TICKET = 'POSITION:4400100'

describe('card refs', () => {
  it('names a position’s first leg and its plan — a later leg never, a deleted card never, another account’s never', () => {
    const plan = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.PLAN, { day: '2026-12-09', symbol: 'XAUUSD', direction: 'LONG' }), BY_OWNER)
    // The add is recorded at the SAME moment as the first leg, and written first: the leg decides, not the moment or the id.
    const add = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.TRADE, { day: '2026-12-09', mt5_position_ticket: TICKET, pyramid_id: 'DEAL:4400100', leg_index: 2, occurred_at: '2026-12-09T12:30:00.000+03:30' }), BY_OWNER)
    const first = createCard(temp.db, makeCardOfKind(account.id, CARD_KINDS.TRADE, { day: '2026-12-09', mt5_position_ticket: TICKET, pyramid_id: 'DEAL:4400100', leg_index: 1, from_plan_card_id: plan.id, occurred_at: '2026-12-09T12:30:00.000+03:30' }), BY_OWNER)
    expect(positionRefsOf(temp.db, account.id, [TICKET, 'POSITION:1'])).toEqual(new Map([[TICKET, { tradeRef: first.ref, planRef: plan.ref }]]))
    expect(refsOfCards(temp.db, account.id, [plan.id, add.id])).toEqual(new Map([[plan.id, plan.ref], [add.id, add.ref]]))

    const other = createAccount(temp.db, makeAccount({ name: 'other' }))
    expect(positionRefsOf(temp.db, other.id, [TICKET])).toEqual(new Map())
    expect(refsOfCards(temp.db, other.id, [plan.id])).toEqual(new Map())
    temp.db.prepare('UPDATE cards SET deleted_at = ? WHERE id = ?').run('2026-12-09T10:00:00.000Z', plan.id)
    expect(positionRefsOf(temp.db, account.id, [TICKET]).get(TICKET)?.planRef).toBeNull()
    expect(refsOfCards(temp.db, account.id, [plan.id])).toEqual(new Map())
  })
})
