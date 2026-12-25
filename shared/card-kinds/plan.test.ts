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
   * Neither of those two is part of the symmetry:
   *
   * - `from_plan_card_id` points from the trade to the plan and never back.
   * - `plan_source` records where a plan's numbers came from. A trade has no such question — it is
   *   what happened, and a `DEAL:` ticket is its own evidence that the terminal supplied it.
   *
   * **Day 21B added three more to the trade's side, and they are the clearest asymmetry of the lot:**
   * `commission_minor`, `swap_minor` and `mt5_broker_time`. A plan cannot carry them because nothing has
   * been charged yet and no broker clock has stamped anything — they are facts about an execution, and a
   * plan is an intention. It is the same reason `profit_minor` belongs to a `#result`: the symmetry this
   * list protects is between what he *meant* to do and what he *did*, and a cost belongs to neither side
   * of it until the doing happens.
   *
   * So: five exceptions, every one of them named, and both directions asserted for each.
   */
  it('gives the two kinds identical field lists, but for the link, the source and the costs', () => {
    // 0030's three (PLAN-1): which either/or group an intention is an alternative in, his name for it, and the
    // analysis it was drawn from. An execution is not an alternative to anything — it happened.
    const PLAN_ONLY = ['plan_source', 'scenario_group_id', 'scenario_label', 'analysis_card_id',
      // 0043's four (GREEN-3): how he meant to get in, and a plan he saw and did not take — with what it would have done.
      // The trade shows its plan's entry type through the link, never as a column of its own (owner's brief).
      'entry_type', 'missed_at', 'hypo_outcome', 'hypo_at',
      // 0051's six (D-838): what «ساخت #plan» derived and the rules it is to be executed by. The grade is on both kinds.
      'plan_sources', 'invalidation_kind', 'invalidation_level_scaled', 'at_1r_action', 'leg2_condition', 'exit_by_minute',
      // 0068's two (UX-8, D-978): a prep plan's «تریگر زد» and the form's 1R target — about an intention before its order.
      'trigger_required', 'triggered_at', 'target_rule',
      // 0079's three (PLAN-CANCEL-1A, D-1043): the price at which an unfilled plan is void, why, and its own expiry.
      'structural_cancel_price_scaled', 'structural_cancel_reason', 'plan_expiry_broker_minute',
      // 0096's two (PLAN-PARTS-2, D-1235): a second target and the first half's lots — an execution has one volume and one end.
      'target2_price_scaled', 'part1_lots_hundredths']
    // 0017's six (23C-2): where a trade's stop came from, and the two stops it is never risked on — what MetaTrader saw.
    const TRADE_ONLY = [
      'from_plan_card_id', 'commission_minor', 'swap_minor', 'mt5_broker_time', 'stop_source', 'stop_set_broker_time',
      'startup_stop_scaled', 'startup_target_scaled', 'close_stop_scaled', 'close_target_scaled',
      // 0021's two (5L-B2): the pyramid an execution is a leg of — a fact about what he did, never about what he meant to.
      'pyramid_id', 'leg_index',
      // 0023's (session 6): how the trade was taken — his answers about an execution — and the position it opened.
      // `setup_id` left this list with 0030 (PLAN-1, owner's ruling): the setup he means to take is the plan's too,
      // and both declaring it is what carries it into the trade recorded from the plan (`seedFrom`).
      'checklist_answers', 'plan_adherence', 'mistake_tags', 'mt5_position_ticket',
      // 0026's four (EXIT-PRICE part 2): how far a closed position went for and against him — a plan was never open.
      'mfe_price_scaled', 'mae_price_scaled', 'avg_exit_price_scaled', 'excursion_timeframe',
      // 0069's one (GREEN-4): how the order that opened it was placed — MetaTrader's word for an execution.
      'order_type',
      // 0071's two (PLAYS-1C): a risk typed afterwards for a closed trade with no R — a plan is never closed with an R.
      'risk_typed_minor', 'risk_typed_at',
    ]

    expect(Object.keys(PlanPayloadSchema.shape).filter((key) => !PLAN_ONLY.includes(key)).sort()).toEqual(
      Object.keys(TradePayloadSchema.shape).filter((key) => !TRADE_ONLY.includes(key)).sort(),
    )

    for (const column of PLAN_ONLY) {
      expect(Object.hasOwn(PlanPayloadSchema.shape, column), `PLAN is missing ${column}`).toBe(true)
      expect(Object.hasOwn(TradePayloadSchema.shape, column), `TRADE grew ${column}`).toBe(false)
    }
    /**
     * Both directions for every exception, not just the plan's. Until day 21B this asserted
     * `from_plan_card_id` alone, by name; with four columns on the trade's side a loop is what keeps the
     * claim honest — a plan that grew a cost column would otherwise pass unremarked.
     */
    for (const column of TRADE_ONLY) {
      expect(Object.hasOwn(TradePayloadSchema.shape, column), `TRADE is missing ${column}`).toBe(true)
      expect(Object.hasOwn(PlanPayloadSchema.shape, column), `PLAN grew ${column}`).toBe(false)
    }
  })
})
