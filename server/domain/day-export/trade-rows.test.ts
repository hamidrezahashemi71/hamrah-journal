import { describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../../shared/card-kinds/index.ts'
import type { Setup } from '../../../shared/schemas/setup.ts'
import { NO_STAMP_INPUT } from '../../../shared/trade-stamps/stamps.ts'
import { INSTANT, makeCardOfKind, makeResultCard, makeTradeCard, testId } from '../../test-support/fixtures.ts'
import { dayFacts } from '../day-review/facts.ts'
import type { DayReviewInput } from '../day-review/input.ts'
import { dayTradeRows } from './trade-rows.ts'

/**
 * **The day's trades, lifted out of `readDayExport`** (SCAN-1, D-1191): one row per position, in the facts' order, each with
 * the figures `trades.csv` writes — and never his tags or his edit count, which only the day export reads beside them.
 * `trades.csv`'s own bytes are held by `export.test.ts` and OPT-0's day golden.
 *
 * Red-proofs, each against this file alone: the close taken from the FIRST result; the price scale dropped; the play's
 * mark read off the wrong card — each turned a case below red.
 */
const ACCOUNT = testId('account')
const DAY = '2026-10-12'
const SETUP: Setup = { id: 'SP2L@1.0', name: 'SP2L', version: '1.0', description: '', own_exit_plan: 0, rr_min_hundredths: null, day_context: null, retired_at: null, created_at: INSTANT, updated_at: INSTANT, checklist: [] }
const GOLD = { account_id: ACCOUNT, symbol: 'XAUUSD', price_scale: 100, value_per_unit_minor: 10_000, lot_step: 1, min_lot: 1 }

const input = (over: Partial<DayReviewInput>): DayReviewInput => ({
  day: DAY, cards: [], settling: [], recorded: [], recordedSettling: [], firstLegs: [], linkedPlans: [], analyses: [], members: [], closedPlanIds: [],
  setups: [SETUP], instruments: [GOLD] as unknown as DayReviewInput['instruments'], aiSources: [], alerts: [], lock: null,
  settings: { allowed_from_minute: null, allowed_to_minute: null }, contexts: [], moods: [], news: { state: 'unknown' }, levelMoves: {}, stamps: NO_STAMP_INPUT, dayEnd: null, ...over,
})

describe('dayTradeRows', () => {
  const plan = makeCardOfKind(ACCOUNT, CARD_KINDS.PLAN, { day: DAY, occurred_at: `${DAY}T09:50:00+03:30`, entry_type: 'BREAKOUT_PULLBACK' })
  const closed = makeTradeCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T10:05:00+03:30`, from_plan_card_id: plan.id, avg_exit_price_scaled: 438_941 })
  const open = makeTradeCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T11:00:00+03:30`, symbol: 'US30', stop_price_scaled: null, target_price_scaled: null })
  const first = makeResultCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T10:20:00+03:30`, settles_card_id: closed.id, loss_minor: 400 })
  const last = makeResultCard(ACCOUNT, { day: DAY, occurred_at: `${DAY}T10:40:00+03:30`, settles_card_id: closed.id, loss_minor: 542 })
  const day = input({ cards: [plan, closed, open], settling: [first, last], linkedPlans: [plan] })
  const facts = dayFacts(day)
  const rows = dayTradeRows(day, facts, new Set([closed.id]))

  it('gives one row per position, in the facts’ order, each beside its own card and fact', () => {
    expect(rows.map((row) => row.card.id)).toEqual([closed.id, open.id])
    expect(rows.map((row) => row.fact)).toEqual(facts.trades.rows)
  })

  it('closes a position when its LAST result was filed, with every result beside it; an open one has none', () => {
    expect(rows[0]?.closedAt).toBe(last.occurred_at)
    expect(rows[0]?.results).toEqual([first, last])
    expect(rows[1]?.closedAt).toBeNull()
    expect(rows[1]?.results).toEqual([])
  })

  it('prices at the account’s own scale, and writes no price for a symbol the account does not define', () => {
    expect(rows.map((row) => row.priceScale)).toEqual([100, null])
  })

  it('reads the plan’s entry type through the link, and the play’s mark of its own card', () => {
    expect(rows.map((row) => row.entryType)).toEqual(['BREAKOUT_PULLBACK', null])
    expect(rows.map((row) => row.namedAfterClose)).toEqual([true, false])
    expect(rows.map((row) => row.stamps)).toEqual([null, null])
  })

  it('never holds his tags or his edit count — the day export adds those itself', () => {
    for (const row of rows) {
      expect(Object.keys(row)).not.toContain('tags')
      expect(Object.keys(row)).not.toContain('revisions')
      expect(Object.keys(row)).not.toContain('orderPart')
    }
  })
})
