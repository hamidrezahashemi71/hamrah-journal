import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CARD_KINDS } from '../../shared/card-kinds/index.ts'
import { createAccount } from './accounts.ts'
import {
  CardLinkRefused,
  createCard,
  getCard,
  updateCard,
  type CardUpdate,
} from './cards.ts'
import { listOpenPlans, OPEN_PLANS_SQL, openPlansParameters } from './open-plans.ts'
import { deleteCard } from './deleted-cards.ts'
import { makeAccount, makeCard, makeCardOfKind } from '../test-support/fixtures.ts'
import { makeTempDb, type TempDb } from '../test-support/temp-db.ts'

/**
 * **The link from a trade to its plan, through the repository** — D-091's two rules, write-once, the
 * cascade that must not be a cascade, and the open-plans list that is derived from all of it.
 *
 * Against a real SQLite file, because two of these are claims about the database: that `ON DELETE SET
 * NULL` really clears the link and keeps the trade, and that a refused link writes nothing at all.
 */

let temp: TempDb
let accountId: string

beforeEach(() => {
  temp = makeTempDb()
  const account = makeAccount()
  createAccount(temp.db, account)
  accountId = account.id
})

afterEach(() => {
  temp.cleanup()
})

function aPlan(account = accountId) {
  return createCard(temp.db, makeCardOfKind(account, CARD_KINDS.PLAN), { by: 'owner' })
}

function aTradeFrom(planId: string, account = accountId) {
  return makeCardOfKind(account, CARD_KINDS.TRADE, { from_plan_card_id: planId })
}

/**
 * A plan with every position column empty. `balance_at_plan_minor` stays: the create route writes it on
 * every plan, words-only included (D-087), which is exactly why it is not a sign of a position.
 */
const WORDS_ONLY = {
  symbol: null,
  direction: null,
  entry_price_scaled: null,
  stop_price_scaled: null,
  target_price_scaled: null,
  volume_lots_hundredths: null,
  risk_input_mode: null,
  risk_pct_bp: null,
} as const

const cardCount = (): number =>
  (temp.db.prepare('SELECT COUNT(*) AS n FROM cards').get() as { n: number }).n

describe('recording a trade from a plan', () => {
  it('writes the link, and reads it back', () => {
    const plan = aPlan()
    const trade = createCard(temp.db, aTradeFrom(plan.id), { by: 'owner' })

    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
  })

  /**
   * **The button creates; it never converts.** The whole feature exists so that the plan still says
   * what he intended after the trade says what happened — so recording a trade must leave the plan's
   * row exactly as it was, down to `updated_at`.
   */
  it('leaves the plan exactly as it was', () => {
    const plan = aPlan()
    createCard(temp.db, aTradeFrom(plan.id), { by: 'owner' })

    expect(getCard(temp.db, plan.id)).toEqual(plan)
  })
})

describe('D-091: what a trade may be recorded from', () => {
  it.each(['ANALYSIS', 'TRADE', 'RESULT', 'NOTE'] as const)(
    'refuses a trade recorded from a %s, and writes nothing',
    (kind) => {
      const target = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS[kind]), { by: 'owner' })
      const before = cardCount()

      expect(() => createCard(temp.db, aTradeFrom(target.id), { by: 'owner' })).toThrow(CardLinkRefused)
      expect(() => createCard(temp.db, aTradeFrom(target.id), { by: 'owner' })).toThrow(/can only be recorded from a plan/)
      expect(cardCount()).toBe(before)
    },
  )

  it('refuses a plan from another account, and writes nothing', () => {
    const other = makeAccount()
    createAccount(temp.db, other)
    const theirPlan = aPlan(other.id)
    const before = cardCount()

    expect(() => createCard(temp.db, aTradeFrom(theirPlan.id), { by: 'owner' })).toThrow(/belongs to a different account/)
    expect(cardCount()).toBe(before)
  })

  /** Refused in a sentence before the foreign key gets to refuse it as `SQLITE_CONSTRAINT_FOREIGNKEY`. */
  it('refuses a plan that does not exist, in words', () => {
    expect(() => createCard(temp.db, aTradeFrom('00000000-0000-4000-8000-00000000dead'), { by: 'owner' })).toThrow(
      /does not exist/,
    )
  })
})

describe('the link is written once', () => {
  /**
   * The type forbids it (`UpdateCardInput` omits the column) and so does the UPDATE (the column is
   * outside its SET clause). This is the second half: a caller that gets past the type — a cast, a
   * future route building a patch by hand — still cannot re-point the trade.
   */
  it('cannot be re-pointed at another plan by a patch', () => {
    const plan = aPlan()
    const otherPlan = aPlan()
    const trade = createCard(temp.db, aTradeFrom(plan.id), { by: 'owner' })

    const sneaky = { from_plan_card_id: otherPlan.id } as unknown as CardUpdate
    updateCard(temp.db, trade.id, sneaky, '2026-09-10T08:00:00+03:30', { by: 'owner' })

    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
  })

  /**
   * **The other end of the link cannot change what it is either** (D-112). A plan patched into a note
   * would leave this trade recorded from a note — D-091 broken after the fact, by an UPDATE the
   * create-time check never sees — and every backup after it would refuse to be taken.
   */
  it('cannot have its plan patched into another kind', () => {
    // A words-only plan — the case that escaped: with no position columns, a NOTE-shaped row is
    // otherwise perfectly valid, so nothing but write-once `kind` stands in the way.
    const plan = createCard(temp.db, makeCard(accountId, { kind: 'PLAN', timeframe: null, body: 'Waiting for London.' }), { by: 'owner' })
    const trade = createCard(temp.db, aTradeFrom(plan.id), { by: 'owner' })

    const sneaky = { kind: 'NOTE', timeframe: null } as unknown as CardUpdate
    const returned = updateCard(temp.db, plan.id, sneaky, '2026-09-10T08:00:00+03:30', { by: 'owner' })

    // What is returned is what is stored — not a NOTE the database never holds.
    expect(returned?.kind).toBe('PLAN')
    expect(getCard(temp.db, plan.id)?.kind).toBe('PLAN')
    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
    expect(listOpenPlans(temp.db, accountId)).toEqual([])
  })

  it('survives an edit of the trade that says nothing about it', () => {
    const plan = aPlan()
    const trade = createCard(temp.db, aTradeFrom(plan.id), { by: 'owner' })

    updateCard(temp.db, trade.id, { body: 'Filled 20 cents worse.' }, '2026-09-10T08:00:00+03:30', { by: 'owner' })

    expect(getCard(temp.db, trade.id)?.from_plan_card_id).toBe(plan.id)
  })
})

describe('deleting a plan', () => {
  /**
   * **Never `CASCADE`** — through `deleteCard`, the path the app really takes. The trade moved real money; tidying
   * away a stale plan must not delete the record of it.
   *
   * **Reversed on 14e (D-218):** this asserted the link was cleared, which was `ON DELETE SET NULL` firing — and a
   * plan restored afterwards could never have got it back. The delete is a mark now, so the link survives.
   */
  it('keeps the trade, with its link intact', () => {
    const plan = aPlan()
    const trade = createCard(temp.db, aTradeFrom(plan.id), { by: 'owner' })

    deleteCard(temp.db, plan.id, '2026-09-16T21:40:00+03:30')

    const survivor = getCard(temp.db, trade.id)
    expect(survivor).not.toBeNull()
    expect(survivor?.from_plan_card_id).toBe(plan.id)
  })
})

describe('the open plans', () => {
  it('lists a plan no trade has been recorded from', () => {
    const plan = aPlan()
    expect(listOpenPlans(temp.db, accountId).map((card) => card.id)).toEqual([plan.id])
  })

  it('does not list a plan a trade has been recorded from', () => {
    const plan = aPlan()
    createCard(temp.db, aTradeFrom(plan.id), { by: 'owner' })
    expect(listOpenPlans(temp.db, accountId)).toEqual([])
  })

  it('lists it once, however many trades were recorded from it', () => {
    const recorded = aPlan()
    createCard(temp.db, aTradeFrom(recorded.id), { by: 'owner' })
    createCard(temp.db, aTradeFrom(recorded.id), { by: 'owner' })
    const open = aPlan()

    expect(listOpenPlans(temp.db, accountId).map((card) => card.id)).toEqual([open.id])
  })

  /** Derived, so deleting the trade reopens the plan with nothing to repair. A status column could not. */
  it('lists the plan again when its trade is deleted', () => {
    const plan = aPlan()
    const trade = createCard(temp.db, aTradeFrom(plan.id), { by: 'owner' })

    deleteCard(temp.db, trade.id, '2026-09-16T21:40:00+03:30')

    expect(listOpenPlans(temp.db, accountId).map((card) => card.id)).toEqual([plan.id])
  })

  it('drops a deleted plan, and the trade it produced is not a plan', () => {
    const plan = aPlan()
    createCard(temp.db, aTradeFrom(plan.id), { by: 'owner' })

    deleteCard(temp.db, plan.id, '2026-09-16T21:40:00+03:30')

    expect(listOpenPlans(temp.db, accountId)).toEqual([])
  })

  it('never lists another account’s plans, or a card that is not a plan', () => {
    const other = makeAccount()
    createAccount(temp.db, other)
    aPlan(other.id)
    createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.ANALYSIS), { by: 'owner' })
    createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.TRADE), { by: 'owner' })

    expect(listOpenPlans(temp.db, accountId)).toEqual([])
  })

  /**
   * **Migration 0004 is actually used.** An index the planner ignores is a migration that costs a
   * row in `schema_migrations` and buys nothing, and nothing else would notice. The statement explained
   * is **the one `listOpenPlans` runs** (since 11d — it used to be a hand-written copy, which the
   * position predicate then left behind), and its probe from each plan into its recorded trades must go
   * through `idx_cards_from_plan` rather than scanning `cards` once per plan.
   */
  it('reads the recorded trades through idx_cards_from_plan, not a scan', () => {
    const plan = temp.db
      .prepare(`EXPLAIN QUERY PLAN ${OPEN_PLANS_SQL}`)
      .all(...openPlansParameters(accountId)) as { detail: string }[]

    const probe = plan.find((step) => step.detail.includes('recorded'))
    expect(probe?.detail).toMatch(/USING (COVERING )?INDEX idx_cards_from_plan/)
  })

  /**
   * **An open plan is an open position** (11d). A plan that is still only words has nothing working,
   * and listed it offered a button that could only record an empty trade — found in the owner's browser.
   */
  it('does not list a plan that is only words', () => {
    createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, WORDS_ONLY), { by: 'owner' })
    expect(listOpenPlans(temp.db, accountId)).toEqual([])
  })

  /**
   * D-101's rule, read by the query: a direction with no price is a position. So is a risk percentage
   * alone. Neither is a column the SQL could skip without the form and the strip disagreeing.
   */
  it('lists a plan whose only position is a direction, or only a risk percentage', () => {
    const direction = createCard(temp.db, makeCardOfKind(accountId, CARD_KINDS.PLAN, { ...WORDS_ONLY, direction: 'SHORT' }), { by: 'owner' })
    const risk = createCard(
      temp.db,
      makeCardOfKind(accountId, CARD_KINDS.PLAN, { ...WORDS_ONLY, risk_pct_bp: 200, occurred_at: '2026-09-10T09:00:00+03:30' }), { by: 'owner' },
    )
    expect(listOpenPlans(temp.db, accountId).map((card) => card.id)).toEqual([direction.id, risk.id])
  })

  it('orders them by when they happened, not by when they were written', () => {
    const later = aPlan()
    const earlier = createCard(
      temp.db,
      makeCardOfKind(accountId, CARD_KINDS.PLAN, { occurred_at: '2026-09-09T08:00:00+03:30' }), { by: 'owner' },
    )

    expect(listOpenPlans(temp.db, accountId).map((card) => card.id)).toEqual([earlier.id, later.id])
  })
})
