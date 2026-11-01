import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { NO_FIGURES } from '../../shared/schemas/breakout.ts'
import { makeAccount, makeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { addPendingBreakout, breakoutsOfCards, fillBreakout } from './breakout-snapshots.ts'
import { BY_OWNER } from './card-revisions.ts'
import { createCard } from './cards.ts'

/**
 * **Written once, filled once — at the repository** (BRK-1, D-870): a second pending row writes nothing, and a second
 * fill changes nothing, whatever it carries. The pass never meets a filled row; this holds the table if anything did.
 */
let temp: TempDb
beforeEach(() => { temp = makeTempDb() })
afterEach(() => { temp.cleanup() })

const AT = '2026-11-01T12:00:00+03:30'

describe('breakout_snapshots', () => {
  it('takes one pending row per card, and one fill — a second of either changes nothing', () => {
    const account = createAccount(temp.db, makeAccount())
    const plan = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', ...POSITION }), BY_OWNER)
    const pending = { card_id: plan.id, account_id: account.id, as_of: AT, auto_analysis_card_id: null }
    expect(addPendingBreakout(temp.db, pending)).toBe(true)
    expect(addPendingBreakout(temp.db, { ...pending, as_of: '2026-11-01T13:00:00+03:30' })).toBe(false)

    expect(fillBreakout(temp.db, plan.id, { ...NO_FIGURES, brk_session: 'LONDON', brk_compression_bp: 6200 }, 1000, AT)).toBe(true)
    const first = breakoutsOfCards(temp.db, [plan.id])
    expect(fillBreakout(temp.db, plan.id, { ...NO_FIGURES, brk_session: 'NY', brk_compression_bp: 9000 }, 100, '2026-11-01T14:00:00+03:30')).toBe(false)
    expect(breakoutsOfCards(temp.db, [plan.id])).toEqual(first)
    expect(first[0]).toMatchObject({ as_of: AT, brk_session: 'LONDON', brk_compression_bp: 6200, price_scale: 1000, brk_computed_at: AT })
  })

  it('fills nothing for a card with no pending row', () => {
    expect(fillBreakout(temp.db, '00000000-0000-4000-8000-000000000000', NO_FIGURES, null, AT)).toBe(false)
  })
})
