import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { BreakoutSnapshotSchema, NO_FIGURES } from '../../shared/schemas/breakout.ts'
import { makeAccount, makeCard, POSITION } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'
import { createAccount } from './accounts.ts'
import { addPendingBreakout, breakoutsOfCards, fillBreakout, stampBreakoutOutcome } from './breakout-snapshots.ts'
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

  it('stamps an outcome only on a filled row, once, touching nothing BRK-1 filled (BRK-2, D-878)', () => {
    const account = createAccount(temp.db, makeAccount())
    const plan = createCard(temp.db, makeCard(account.id, { kind: 'PLAN', ...POSITION }), BY_OWNER)
    addPendingBreakout(temp.db, { card_id: plan.id, account_id: account.id, as_of: AT, auto_analysis_card_id: null })
    const stamp = { brk_outcome: 'FOLLOWED', brk_outcome_at: '2026-11-01T15:00:00+03:30', brk_mfe_r_hundredths: 210, brk_atr_at_stamp_scaled: 4100 } as const
    expect(stampBreakoutOutcome(temp.db, plan.id, stamp)).toBe(false) // pending: no outcome on a row with no figures
    fillBreakout(temp.db, plan.id, { ...NO_FIGURES, brk_session: 'LONDON', brk_level_scaled: 4_150_000, brk_level_source: 'PLAN_ENTRY' }, 1000, AT)
    const filled = breakoutsOfCards(temp.db, [plan.id])[0]
    expect(stampBreakoutOutcome(temp.db, plan.id, stamp)).toBe(true)
    expect(stampBreakoutOutcome(temp.db, plan.id, { ...stamp, brk_outcome: 'STOPPED', brk_mfe_r_hundredths: 0 })).toBe(false)
    expect(breakoutsOfCards(temp.db, [plan.id])[0]).toEqual({ ...filled, ...stamp })
  })

  it.each([
    ['an outcome on a pending row', { brk_computed_at: null, brk_outcome: 'FAILED', brk_outcome_at: AT }],
    ['a best move with no outcome', { brk_computed_at: AT, price_scale: 1000, brk_mfe_r_hundredths: 120 }],
    ['an ATR at the stamp with no outcome', { brk_computed_at: AT, price_scale: 1000, brk_atr_at_stamp_scaled: 4100 }],
    ['an ATR at the stamp with no scale', { brk_computed_at: AT, brk_outcome: 'NO_TRIGGER', brk_outcome_at: AT, brk_atr_at_stamp_scaled: 4100 }],
  ])('refuses a row — a damaged backup\'s on restore — with %s (the reviewer\'s m2)', (_name, over) => {
    const row = {
      card_id: '00000000-0000-4000-8000-000000000001', account_id: '00000000-0000-4000-8000-000000000002', as_of: AT, price_scale: null, auto_analysis_card_id: null,
      ...NO_FIGURES, brk_outcome: null, brk_outcome_at: null, brk_mfe_r_hundredths: null, brk_atr_at_stamp_scaled: null, ...over, // each case names its brk_computed_at
    }
    expect(BreakoutSnapshotSchema.safeParse(row).success).toBe(false)
  })
})
