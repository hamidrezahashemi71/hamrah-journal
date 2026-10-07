import { describe, expect, it } from 'vitest'

import { PlanPayloadSchema } from './plan.ts'
import { POSITION_COLUMN_NAMES } from './position.ts'
import { TradePayloadSchema } from './trade.ts'

describe('the PLAN payload', () => {
  it('accepts a body with a timeframe', () => {
    expect(
      PlanPayloadSchema.safeParse({ body: 'Buy the retest at 4394.12.', timeframe: 'M15' }).success,
    ).toBe(true)
  })

  /**
   * A plan with nothing but words is a real plan — the numbers arrive as he reads them off the
   * chart, and a form that refused to save until every box was full is a form he stops using.
   */
  it('accepts a plan with no position on it yet', () => {
    expect(PlanPayloadSchema.safeParse({ body: 'Waiting for London.', timeframe: null }).success).toBe(
      true,
    )
  })

  it('accepts the full position', () => {
    const parsed = PlanPayloadSchema.safeParse({
      body: '',
      timeframe: 'M15',
      symbol: 'XAUUSD',
      direction: 'LONG',
      entry_price_scaled: 439412,
      stop_price_scaled: 438941,
      target_price_scaled: 440354,
      volume_lots_hundredths: 4,
      risk_input_mode: 'PERCENT',
      risk_pct_bp: 100,
      balance_at_plan_minor: 1000000,
    })
    expect(parsed.success).toBe(true)
  })

  it('rejects money — a plan is not its result', () => {
    expect(PlanPayloadSchema.safeParse({ body: '', timeframe: null, profit_minor: 0 }).success).toBe(
      false,
    )
  })

  /**
   * **Declared since day 18, with the fill that answers it.** Until then this test asserted the
   * opposite — *"does not declare plan_source, so every plan is hand-written by construction"* — which
   * was true for exactly as long as nothing could read a terminal. The column and its kind-conditional
   * CHECK have existed since migration 0002; 11b put them there because SQLite cannot add such a CHECK
   * by `ALTER`, and `plan.ts` has said ever since that *"the fill's own session adds the one line"*.
   *
   * `null` still means hand-written, which is every plan written before today. What the column buys is
   * that a later review can tell an intention he typed from one the terminal supplied — different
   * evidence about his discipline, and indistinguishable without it.
   */
  it('declares plan_source, and takes only the two sources a plan can have', () => {
    expect(Object.hasOwn(PlanPayloadSchema.shape, 'plan_source')).toBe(true)
    expect(
      PlanPayloadSchema.safeParse({ body: '', timeframe: null, plan_source: 'PENDING_ORDER' }).success,
    ).toBe(true)
    expect(
      PlanPayloadSchema.safeParse({ body: '', timeframe: null, plan_source: 'OPEN_POSITION' }).success,
    ).toBe(true)
    // A closed deal is never a plan's source: its outcome is known, so every warning would pass by
    // construction and the card would be prophecy written after the fact (MT5 §11).
    expect(
      PlanPayloadSchema.safeParse({ body: '', timeframe: null, plan_source: 'CLOSED_DEAL' }).success,
    ).toBe(false)
  })

  /** Absent is hand-written, and that is the default rather than a value any form has to send. */
  it('leaves plan_source and mt5_ticket null when nothing supplies them', () => {
    const parsed = PlanPayloadSchema.safeParse({ body: 'Waiting for London.', timeframe: null })
    expect(parsed.success && parsed.data.plan_source).toBeNull()
    expect(parsed.success && parsed.data.mt5_ticket).toBeNull()
  })

  /**
   * The ticket carries its namespace, and a plan may only hold the two a plan can be filled from —
   * `filledFromTerminal`. A bare number is refused: in MT5 a position's identifier is normally the
   * ticket of the order that opened it, so a number alone would mean different things on different
   * cards (D-233).
   */
  it('takes an ORDER or POSITION ticket, and refuses a bare number', () => {
    for (const ticket of ['ORDER:375371967', 'POSITION:379336023']) {
      expect(PlanPayloadSchema.safeParse({ body: '', timeframe: null, mt5_ticket: ticket }).success).toBe(true)
    }
    expect(PlanPayloadSchema.safeParse({ body: '', timeframe: null, mt5_ticket: '379336023' }).success).toBe(false)
  })
})

/**
 * **The symmetry Part 2 §10 is built on, asserted rather than asked for.**
 *
 * Intended on a plan, actual on a trade — and the later question, *"did I do what I said I would?"*,
 * is answerable only while the two carry the same columns. §10 says so in prose. `position.ts` makes
 * it one declaration, which is what actually holds it; this is the test that says so out loud, and
 * it is the one that fails if someone gives one kind a column and forgets the other.
 */
describe('#plan and #trade carry the same position', () => {
  it('declares every position column on both kinds', () => {
    for (const column of POSITION_COLUMN_NAMES) {
      expect(Object.hasOwn(PlanPayloadSchema.shape, column), `PLAN is missing ${column}`).toBe(true)
      expect(Object.hasOwn(TradePayloadSchema.shape, column), `TRADE is missing ${column}`).toBe(
        true,
      )
    }
  })

  /**
   * Both directions. The loop above would pass if a kind grew an *extra* position column the other
   * did not have, which is drift wearing the other hat.
   *
   * **They differ by exactly two fields, and the test names both.** Until 11c′ this asserted identical
   * lists; declaring `from_plan_card_id` on `#trade` turned it red, as it should have, and day 18's two
   * on `#plan` turned it red again. Each time the honest move is to name the exception rather than
   * loosen the rule to "the position columns match", which would let any other extra field through
   * unremarked.
   *
   * **Day 21 moved `mt5_ticket` out of this list, which is what the previous note said would happen:**
   * *"asymmetric today only … a `#trade` is filled from the opening deal, in its own session, and takes
   * the column then."* It did, `filledFromTerminal` says so, and the two kinds now hold the ticket
   * alike — a `#plan` from its order or position, a `#trade` from the opening deal.
   *
   * Neither of the two that remain is part of the symmetry:
   *
   * - `from_plan_card_id` points from the trade to the plan and never back.
   * - `plan_source` records where a plan's numbers came from. A trade has no such question — it is
   *   what happened, and a `DEAL:` ticket is its own evidence that the terminal supplied it.
   */
  it('gives the two kinds identical field lists, but for the link and the source', () => {
    const PLAN_ONLY = ['plan_source']
    const TRADE_ONLY = ['from_plan_card_id']

    expect(Object.keys(PlanPayloadSchema.shape).filter((key) => !PLAN_ONLY.includes(key)).sort()).toEqual(
      Object.keys(TradePayloadSchema.shape).filter((key) => !TRADE_ONLY.includes(key)).sort(),
    )

    for (const column of PLAN_ONLY) {
      expect(Object.hasOwn(PlanPayloadSchema.shape, column), `PLAN is missing ${column}`).toBe(true)
      expect(Object.hasOwn(TradePayloadSchema.shape, column), `TRADE grew ${column}`).toBe(false)
    }
    expect(Object.hasOwn(PlanPayloadSchema.shape, 'from_plan_card_id')).toBe(false)
  })
})
